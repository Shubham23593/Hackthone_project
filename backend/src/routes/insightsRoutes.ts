import { Router } from 'express';
import { chatWithMentor, getRecommendations } from '../controllers/aiController';
import {
  getAnalyticsOverview,
  getCategoryAnalytics,
  getDashboardSummary,
  getProductivityIntelligence,
  getDailyMissionsOverview,
  getWeeklyAnalytics,
} from '../controllers/analyticsController';
import {
  getConsistency,
  getConsistencyHistory,
  handleCompleteRecovery,
  handleDailyCheckIn,
  handleSimulateMiss,
} from '../controllers/consistencyController';
import {
  getLearningTopics,
  postFlashcard,
  postFlashcardReview,
  postLearningTopic,
  patchLearningNote,
  postGenerateNoteFlashcards,
  postQuizAttempt,
} from '../controllers/learningController';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  createFlashcardSchema,
  createLearningTopicSchema,
  dailyCheckInSchema,
  mentorChatSchema,
  recordQuizSchema,
  reviewFlashcardSchema,
  updateLearningNoteSchema,
} from '../validators/schemas';

export const consistencyRouter = Router();
consistencyRouter.use(requireAuth);
consistencyRouter.get('/', getConsistency);
consistencyRouter.get('/history', getConsistencyHistory);
consistencyRouter.post('/check-in', validateBody(dailyCheckInSchema), handleDailyCheckIn);
consistencyRouter.post('/simulate-miss', handleSimulateMiss);

export const recoveryRouter = Router();
recoveryRouter.use(requireAuth);
recoveryRouter.post('/complete', handleCompleteRecovery);

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);
analyticsRouter.get('/overview', getAnalyticsOverview);
analyticsRouter.get('/weekly', getWeeklyAnalytics);
analyticsRouter.get('/categories', getCategoryAnalytics);
analyticsRouter.get('/dashboard', getDashboardSummary);
analyticsRouter.get('/intelligence', getProductivityIntelligence);
analyticsRouter.get('/missions/daily', getDailyMissionsOverview);

export const learningRouter = Router();
learningRouter.use(requireAuth);
learningRouter.get('/topics', getLearningTopics);
learningRouter.post('/topics', validateBody(createLearningTopicSchema), postLearningTopic);
learningRouter.patch('/topics/:id', validateBody(updateLearningNoteSchema), patchLearningNote);
learningRouter.post('/topics/:id/generate-flashcards', postGenerateNoteFlashcards);
learningRouter.post('/topics/:id/flashcards', validateBody(createFlashcardSchema), postFlashcard);
learningRouter.post(
  '/topics/:id/flashcards/:cardId/review',
  validateBody(reviewFlashcardSchema),
  postFlashcardReview
);
learningRouter.post('/topics/:id/quiz', validateBody(recordQuizSchema), postQuizAttempt);

export const aiRouter = Router();
aiRouter.use(requireAuth);
aiRouter.post('/mentor', validateBody(mentorChatSchema), chatWithMentor);
aiRouter.post('/recommendations', getRecommendations);
