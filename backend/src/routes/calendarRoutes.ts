import { Router } from 'express';
import { beginGoogleCalendarConnection, disconnectGoogleCalendar, finishGoogleCalendarConnection, getGoogleCalendarStatus, getPushConfiguration, removePushSubscription, savePushSubscription, syncGoogleCalendarForUser } from '../controllers/calendarController';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { pushSubscriptionSchema, pushUnsubscribeSchema } from '../validators/schemas';

export const calendarRouter = Router();
calendarRouter.get('/google/callback', finishGoogleCalendarConnection);
calendarRouter.use(requireAuth);
calendarRouter.get('/google/status', getGoogleCalendarStatus);
calendarRouter.post('/google/connect', beginGoogleCalendarConnection);
calendarRouter.post('/google/sync', syncGoogleCalendarForUser);
calendarRouter.delete('/google/disconnect', disconnectGoogleCalendar);
calendarRouter.get('/push/config', getPushConfiguration);
calendarRouter.post('/push/subscriptions', validateBody(pushSubscriptionSchema), savePushSubscription);
calendarRouter.delete('/push/subscriptions', validateBody(pushUnsubscribeSchema), removePushSubscription);
