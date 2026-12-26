import { calendarFeatureConfigured, syncAllConnectedGoogleCalendars } from './googleCalendarService';

let running = false;

async function syncPass() {
  if (!calendarFeatureConfigured() || running) return;
  running = true;
  try { await syncAllConnectedGoogleCalendars(); }
  finally { running = false; }
}

export function startCalendarSyncWorker() {
  const timer = setInterval(() => { void syncPass(); }, 5 * 60_000);
  timer.unref();
  void syncPass();
}
