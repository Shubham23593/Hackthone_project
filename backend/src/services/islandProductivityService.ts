import { Types } from 'mongoose';
import { FocusSession } from '../models/FocusSession';
import { LearningTopic } from '../models/LearningTopic';
import { Task } from '../models/Task';
import { World } from '../models/World';
import { creditCoins, unlockAchievement } from './rewardService';
import { initializeStarterWorld } from './worldService';
import { getDayKey, startOfDay } from '../utils/appHelpers';

export async function recordLearningGardenActivity(params: {
  userId: string | Types.ObjectId;
  kind: 'review' | 'quiz';
  correct?: boolean;
}) {
  await initializeStarterWorld(params.userId);
  const points = params.kind === 'review' ? 1 : params.correct ? 3 : 1;
  const world = await World.findOneAndUpdate(
    { userId: params.userId },
    {
      $inc: {
        'knowledgeGarden.points': points,
        'knowledgeGarden.reviewsCompleted': params.kind === 'review' ? 1 : 0,
        'knowledgeGarden.quizzesCompleted': params.kind === 'quiz' ? 1 : 0,
      },
    },
    { returnDocument: 'after' }
  );
  if (!world) throw new Error('Island world was not initialized');
  const garden = world.knowledgeGarden;
  const nextLevel = Math.floor(garden.points / 10);
  if (nextLevel > garden.level) {
    await World.updateOne(
      { userId: params.userId, 'knowledgeGarden.level': { $lt: nextLevel } },
      { $set: { 'knowledgeGarden.level': nextLevel } }
    );
    garden.level = nextLevel;
  }

  if (garden.points >= 10) {
    await unlockAchievement({ userId: params.userId, key: 'knowledge_garden_10', title: 'Knowledge Garden', description: 'Grew your garden through real flashcard reviews and quizzes.', badgeColor: 'sage' });
  }
  if (garden.points >= 50) {
    await unlockAchievement({ userId: params.userId, key: 'knowledge_garden_50', title: 'Garden of Learning', description: 'Reached 50 Knowledge Garden growth points through learning activity.', badgeColor: 'forest' });
  }
  return world.knowledgeGarden;
}

export async function getDailyMissions(userId: string | Types.ObjectId) {
  const now = new Date();
  const dayKey = getDayKey(now);
  const dayStart = startOfDay(now);
  const [tasks, focusCount, topics] = await Promise.all([
    Task.find({ userId }).select('status completedAt scheduledStart parentTaskId dailyCompletionHistory').lean(),
    FocusSession.countDocuments({ userId, status: 'completed', completedAt: { $gte: dayStart } }),
    LearningTopic.find({ userId }).select('flashcards.lastReviewedAt quizAttempts.takenAt').lean(),
  ]);
  const scheduledDoneIds = new Set<string>();
  tasks.forEach((task) => {
    if (task.scheduledStart && task.completedAt && task.completedAt >= dayStart) scheduledDoneIds.add(task._id.toString());
    if (task.scheduledStart && (task.dailyCompletionHistory || []).some((entry) => entry.dateKey === dayKey)) scheduledDoneIds.add(task._id.toString());
  });
  const scheduledCount = scheduledDoneIds.size;
  const subtaskCount = tasks.filter((task) => task.parentTaskId && task.status === 'completed' && task.completedAt && task.completedAt >= dayStart).length;
  const reviewCount = topics.reduce((n, topic) => n + (topic.flashcards || []).filter((card) => card.lastReviewedAt && card.lastReviewedAt >= dayStart).length, 0);

  const definitions = [
    { key: 'scheduled_tasks', title: 'Keep your plan moving', description: 'Complete two tasks you scheduled for today.', progress: Math.min(2, scheduledCount), target: 2, rewardCoins: 5 },
    { key: 'focus_session', title: 'Make room for focus', description: 'Complete one focus session.', progress: Math.min(1, focusCount), target: 1, rewardCoins: 5 },
    { key: 'flashcard_reviews', title: 'Water the Knowledge Garden', description: 'Review five flashcards.', progress: Math.min(5, reviewCount), target: 5, rewardCoins: 5 },
    { key: 'project_step', title: 'Build one project step', description: 'Complete one project subtask.', progress: Math.min(1, subtaskCount), target: 1, rewardCoins: 5 },
  ];
  const missions = await Promise.all(definitions.map(async (mission) => {
    const completed = mission.progress >= mission.target;
    const reward = completed ? await creditCoins({
      userId,
      amount: mission.rewardCoins,
      category: 'Daily Mission',
      description: `Daily mission completed: ${mission.title}`,
      referenceType: 'DailyMission',
      referenceId: `${dayKey}:${mission.key}`,
      idempotencyKey: `daily_mission:${userId.toString()}:${dayKey}:${mission.key}`,
      type: 'bonus',
    }) : null;
    return { ...mission, completed, rewardCoinsAwarded: reward?.awarded || 0, rewardEligible: completed };
  }));
  const world = await World.findOne({ userId }).select('knowledgeGarden');
  return { dateKey: dayKey, missions, knowledgeGarden: world?.knowledgeGarden || { points: 0, reviewsCompleted: 0, quizzesCompleted: 0, level: 0 } };
}
