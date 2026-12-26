import { createHash, randomBytes } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { CalendarIntegration } from '../models/CalendarIntegration';
import { CalendarOAuthState } from '../models/CalendarOAuthState';
import { PushSubscription } from '../models/PushSubscription';
import { Task } from '../models/Task';
import { env } from '../config/env';
import { calendarFeatureConfigured, googleRedirectUri, makeGoogleAuthUrl, saveGoogleConnection, syncGoogleCalendar } from '../services/googleCalendarService';
import { pushConfigured } from '../services/webPushService';
import { AppError } from '../utils/appHelpers';

const stateHash = (state: string) => createHash('sha256').update(state).digest('hex');
const frontendSettingsUrl = (result: string) => `${env.frontendUrl.split(',')[0].replace(/\/$/, '')}/settings?${result}`;

export async function getGoogleCalendarStatus(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const connection = await CalendarIntegration.findOne({ userId: req.userId!, provider: 'google' }).select('connectedAt lastSyncedAt');
    res.json({ success: true, configured: calendarFeatureConfigured(), connected: Boolean(connection), connectedAt: connection?.connectedAt || null, lastSyncedAt: connection?.lastSyncedAt || null });
  } catch (error) { next(error); }
}

export async function beginGoogleCalendarConnection(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const state = randomBytes(32).toString('base64url');
    await CalendarOAuthState.findOneAndUpdate({ userId: req.userId! }, { stateHash: stateHash(state), expiresAt: new Date(Date.now() + 10 * 60_000) }, { upsert: true });
    res.json({ success: true, authorizationUrl: makeGoogleAuthUrl(state), redirectUri: googleRedirectUri() });
  } catch (error) { next(error); }
}

export async function finishGoogleCalendarConnection(req: Request, res: Response) {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const record = state ? await CalendarOAuthState.findOne({ stateHash: stateHash(state), expiresAt: { $gt: new Date() } }).select('+stateHash') : null;
  if (!record) return res.redirect(frontendSettingsUrl('calendar=error&reason=invalid_state'));
  await record.deleteOne();
  if (!code || req.query.error) return res.redirect(frontendSettingsUrl('calendar=error&reason=authorization_denied'));
  try {
    await saveGoogleConnection(record.userId.toString(), code);
    return res.redirect(frontendSettingsUrl('calendar=connected'));
  } catch {
    return res.redirect(frontendSettingsUrl('calendar=error&reason=token_exchange'));
  }
}

export async function syncGoogleCalendarForUser(req: AuthRequest, res: Response, next: NextFunction) {
  try { const result = await syncGoogleCalendar(req.userId!); res.json({ success: true, message: `Calendar synced: ${result.imported} Google events pulled and ${result.exportedOrUpdated} HABITERRA blocks sent.`, ...result }); }
  catch (error) { next(error); }
}

export async function disconnectGoogleCalendar(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    await CalendarIntegration.deleteOne({ userId, provider: 'google' });
    await CalendarOAuthState.deleteOne({ userId });
    await Task.deleteMany({ userId, isCalendarCommitment: true, calendarProviderEventId: { $exists: true } });
    await Task.updateMany({ userId, googleCalendarEventId: { $exists: true } }, { $unset: { googleCalendarEventId: 1, googleCalendarSnapshot: 1 } });
    res.json({ success: true, message: 'Google Calendar disconnected.' });
  } catch (error) { next(error); }
}

export async function getPushConfiguration(_req: AuthRequest, res: Response) {
  res.json({ success: true, configured: pushConfigured(), publicKey: pushConfigured() ? env.vapidPublicKey : null });
}

export async function savePushSubscription(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!pushConfigured()) throw new AppError('Server push notifications are not configured.', 503, 'PUSH_NOT_CONFIGURED');
    const endpoint = new URL(req.body.endpoint);
    if (endpoint.protocol !== 'https:') throw new AppError('Push endpoint must use HTTPS.', 400, 'INVALID_PUSH_ENDPOINT');
    await PushSubscription.findOneAndUpdate({ endpoint: req.body.endpoint }, { userId: req.userId!, endpoint: req.body.endpoint, p256dh: req.body.keys.p256dh, auth: req.body.keys.auth, expirationTime: req.body.expirationTime ?? undefined }, { upsert: true, returnDocument: 'after' });
    res.json({ success: true, message: 'This device is ready for scheduled reminders.' });
  } catch (error) { next(error); }
}

export async function removePushSubscription(req: AuthRequest, res: Response, next: NextFunction) {
  try { await PushSubscription.deleteOne({ userId: req.userId!, endpoint: req.body.endpoint }); res.json({ success: true }); }
  catch (error) { next(error); }
}
