import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env';
import { CalendarIntegration } from '../models/CalendarIntegration';
import { Task } from '../models/Task';
import { AppError } from '../utils/appHelpers';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const SCOPES = 'https://www.googleapis.com/auth/calendar.events';

export function googleRedirectUri() {
  return env.googleCalendarRedirectUri || `${env.backendPublicUrl.replace(/\/$/, '')}/api/calendar/google/callback`;
}

export function calendarFeatureConfigured() {
  return Boolean(env.googleCalendarClientId && env.googleCalendarClientSecret);
}

export function makeGoogleAuthUrl(state: string) {
  if (!calendarFeatureConfigured()) throw new AppError('Google Calendar is not configured on this server.', 503, 'CALENDAR_NOT_CONFIGURED');
  const url = new URL(GOOGLE_AUTH);
  url.searchParams.set('client_id', env.googleCalendarClientId);
  url.searchParams.set('redirect_uri', googleRedirectUri());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  return url.toString();
}

function encryptionKey() {
  return createHash('sha256').update(env.jwtSecret).update('habiterra-google-calendar-refresh-token').digest();
}

function encryptToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

function decryptToken(value: string) {
  const [ivText, tagText, ciphertextText] = value.split('.');
  if (!ivText || !tagText || !ciphertextText) throw new AppError('Calendar connection data is invalid.', 500, 'CALENDAR_TOKEN_INVALID');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, 'base64url')), decipher.final()]).toString('utf8');
}

async function exchangeToken(body: URLSearchParams) {
  const response = await fetch(GOOGLE_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const payload = await response.json() as { access_token?: string; refresh_token?: string; error_description?: string };
  if (!response.ok || !payload.access_token) throw new AppError(payload.error_description || 'Google Calendar authorization failed.', 502, 'GOOGLE_AUTH_FAILED');
  return payload;
}

export async function saveGoogleConnection(userId: string, code: string) {
  const tokens = await exchangeToken(new URLSearchParams({
    code, client_id: env.googleCalendarClientId, client_secret: env.googleCalendarClientSecret,
    redirect_uri: googleRedirectUri(), grant_type: 'authorization_code',
  }));
  if (!tokens.refresh_token) throw new AppError('Google did not return a refresh token. Disconnect HABITERRA in Google Account permissions and reconnect.', 400, 'GOOGLE_REFRESH_TOKEN_MISSING');
  await CalendarIntegration.findOneAndUpdate({ userId, provider: 'google' }, {
    $set: { refreshTokenEncrypted: encryptToken(tokens.refresh_token), connectedAt: new Date() },
    $unset: { oauthStateHash: 1, oauthStateExpiresAt: 1 },
  }, { upsert: true, returnDocument: 'after' });
}

async function accessToken(userId: string) {
  const connection = await CalendarIntegration.findOne({ userId, provider: 'google' }).select('+refreshTokenEncrypted');
  if (!connection) throw new AppError('Connect Google Calendar first.', 400, 'CALENDAR_NOT_CONNECTED');
  const refreshToken = decryptToken(connection.refreshTokenEncrypted);
  const tokens = await exchangeToken(new URLSearchParams({
    client_id: env.googleCalendarClientId, client_secret: env.googleCalendarClientSecret,
    refresh_token: refreshToken, grant_type: 'refresh_token',
  }));
  return tokens.access_token!;
}

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  extendedProperties?: { private?: { habiterraTaskId?: string } };
}

async function googleRequest<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init?.headers } });
  if (!response.ok) throw new AppError(`Google Calendar request failed (${response.status}).`, 502, 'GOOGLE_CALENDAR_REQUEST_FAILED');
  if (response.status === 204) return {} as T;
  return await response.json() as T;
}

const dateOf = (raw?: string) => raw ? new Date(raw.length === 10 ? `${raw}T00:00:00` : raw) : null;

export async function syncGoogleCalendar(userId: string) {
  if (!calendarFeatureConfigured()) throw new AppError('Google Calendar is not configured on this server.', 503, 'CALENDAR_NOT_CONFIGURED');
  const token = await accessToken(userId);
  const start = new Date(); start.setDate(start.getDate() - 14);
  const end = new Date(); end.setDate(end.getDate() + 60);
  const url = new URL(GOOGLE_EVENTS);
  url.searchParams.set('singleEvents', 'true'); url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('maxResults', '2500'); url.searchParams.set('timeMin', start.toISOString()); url.searchParams.set('timeMax', end.toISOString());
  const remote = await googleRequest<{ items?: GoogleEvent[] }>(token, url.toString());
  const events = (remote.items || []).filter((event) => event.id && event.status !== 'cancelled' && !event.extendedProperties?.private?.habiterraTaskId)
    .map((event) => ({ event, startAt: dateOf(event.start?.dateTime || event.start?.date), endAt: dateOf(event.end?.dateTime || event.end?.date) }))
    .filter((entry) => entry.startAt && entry.endAt && entry.endAt > entry.startAt);
  const ids: string[] = [];
  for (const { event, startAt, endAt } of events) {
    ids.push(event.id);
    const duration = Math.max(5, Math.ceil((endAt!.getTime() - startAt!.getTime()) / 60_000));
    await Task.updateOne({ userId, calendarProviderEventId: event.id }, { $set: {
      userId, title: event.summary?.trim().slice(0, 160) || 'Google Calendar event',
      description: event.description?.slice(0, 1000) || 'Synced from Google Calendar',
      category: 'Personal', priority: 'medium', status: 'pending', dueDate: startAt,
      estimatedMinutes: Math.min(480, duration), isCalendarCommitment: true, isInbox: false,
      isRecurring: false, recurrencePattern: 'none', scheduledStart: startAt, scheduledEnd: endAt,
    } }, { upsert: true });
  }
  await Task.deleteMany({ userId, isCalendarCommitment: true, calendarProviderEventId: { $exists: true, ...(ids.length ? { $nin: ids } : {}) }, dueDate: { $gte: start, $lte: end } });

  const appTasks = await Task.find({ userId, status: 'pending', isInbox: { $ne: true }, isCalendarCommitment: { $ne: true }, scheduledStart: { $gte: start, $lte: end }, scheduledEnd: { $exists: true } });
  let pushed = 0;
  for (const task of appTasks) {
    const snapshot = createHash('sha256').update(JSON.stringify([task.title, task.description, task.scheduledStart?.toISOString(), task.scheduledEnd?.toISOString()])).digest('hex');
    if (task.googleCalendarEventId && task.googleCalendarSnapshot === snapshot) continue;
    const body = JSON.stringify({ summary: task.title, description: task.description || 'Planned in HABITERRA', start: { dateTime: task.scheduledStart!.toISOString() }, end: { dateTime: task.scheduledEnd!.toISOString() }, extendedProperties: { private: { habiterraTaskId: task._id.toString() } } });
    if (task.googleCalendarEventId) {
      await googleRequest(token, `${GOOGLE_EVENTS}/${encodeURIComponent(task.googleCalendarEventId)}`, { method: 'PATCH', body });
    } else {
      const created = await googleRequest<{ id: string }>(token, GOOGLE_EVENTS, { method: 'POST', body });
      task.googleCalendarEventId = created.id; await task.save();
    }
    task.googleCalendarSnapshot = snapshot;
    await task.save();
    pushed += 1;
  }
  await CalendarIntegration.updateOne({ userId, provider: 'google' }, { $set: { lastSyncedAt: new Date() } });
  return { imported: events.length, exportedOrUpdated: pushed, rangeStart: start.toISOString(), rangeEnd: end.toISOString() };
}

export async function syncAllConnectedGoogleCalendars() {
  if (!calendarFeatureConfigured()) return;
  const connections = await CalendarIntegration.find({ provider: 'google' }).select('userId').limit(1000);
  for (const connection of connections) {
    try { await syncGoogleCalendar(connection.userId.toString()); }
    catch (error) { console.error('[HABITERRA] Google Calendar auto-sync failed for one account:', error); }
  }
}
