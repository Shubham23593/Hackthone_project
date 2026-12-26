import { FocusSession } from '../models/FocusSession';
import { PushSubscription } from '../models/PushSubscription';
import { Task } from '../models/Task';
import { pushConfigured, sendPushToUser } from './webPushService';

let running = false;

async function deliverOnce(userId: string, payload: { title: string; body: string; url: string }) {
  try {
    const available = await PushSubscription.exists({ userId });
    if (!available) return false;
    return (await sendPushToUser(userId, payload)) > 0;
  } catch (error) { console.error('[HABITERRA] Could not queue reminder:', error); return false; }
}

async function processReminders() {
  if (!pushConfigured() || running) return;
  running = true;
  try {
    const now = new Date();
    const soon = new Date(now.getTime() + 5 * 60_000);
    const startingTasks = await Task.find({ status: 'pending', isInbox: { $ne: true }, isCalendarCommitment: { $ne: true }, scheduledStart: { $gt: now, $lte: soon }, startReminderSentAt: { $exists: false } }).limit(100);
    for (const task of startingTasks) {
      const claimed = await Task.findOneAndUpdate({ _id: task._id, status: 'pending', scheduledStart: task.scheduledStart, startReminderSentAt: { $exists: false } }, { $set: { startReminderSentAt: now } });
      if (!claimed) continue;
      const sent = await deliverOnce(task.userId.toString(), { title: 'HABITERRA · coming up', body: `${task.title} starts in the next few minutes.`, url: '/tasks' });
      if (!sent) await Task.updateOne({ _id: task._id }, { $unset: { startReminderSentAt: 1 } });
    }

    const endedTasks = await Task.find({ status: 'pending', isInbox: { $ne: true }, isCalendarCommitment: { $ne: true }, scheduledEnd: { $lte: now }, endReminderSentAt: { $exists: false } }).limit(100);
    for (const task of endedTasks) {
      const claimed = await Task.findOneAndUpdate({ _id: task._id, status: 'pending', scheduledEnd: task.scheduledEnd, endReminderSentAt: { $exists: false } }, { $set: { endReminderSentAt: now } });
      if (!claimed) continue;
      const sent = await deliverOnce(task.userId.toString(), { title: 'HABITERRA · work block finished', body: `Your scheduled time for “${task.title}” has ended. Take a break or update your plan.`, url: '/tasks' });
      if (!sent) await Task.updateOne({ _id: task._id }, { $unset: { endReminderSentAt: 1 } });
    }

    const sessions = await FocusSession.find({ status: 'active', completionNotificationSentAt: { $exists: false } }).limit(100);
    for (const session of sessions) {
      const elapsed = session.accumulatedActiveSeconds + Math.max(0, Math.floor((now.getTime() - session.lastResumedAt.getTime()) / 1000));
      const duration = session.selectedDuration || session.plannedMinutes;
      if (elapsed < duration * 60) continue;
      const claimed = await FocusSession.findOneAndUpdate({ _id: session._id, status: 'active', completionNotificationSentAt: { $exists: false } }, { $set: { completionNotificationSentAt: now } });
      if (!claimed) continue;
      const sent = await deliverOnce(session.userId.toString(), { title: 'HABITERRA · focus complete', body: `Your ${duration}-minute focus session for “${session.title}” has reached zero.`, url: '/focus' });
      if (!sent) await FocusSession.updateOne({ _id: session._id }, { $unset: { completionNotificationSentAt: 1 } });
    }
  } catch (error) {
    console.error('[HABITERRA] Reminder delivery pass failed:', error);
  } finally { running = false; }
}

export function startReminderWorker() {
  const timer = setInterval(() => { void processReminders(); }, 15_000);
  timer.unref();
  void processReminders();
}
