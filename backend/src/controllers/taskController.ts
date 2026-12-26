import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { ConsistencyLog } from '../models/ConsistencyLog';
import { FocusSession } from '../models/FocusSession';
import { Task, TaskCategory, TaskPriority } from '../models/Task';
import { recordPositiveActivity } from '../services/consistencyService';
import { generateProductivityIntelligence } from '../services/productivityIntelligenceService';
import {
  awardDailyConsistencyReward,
  awardNormalTaskReward,
  REWARD_CONFIG,
  unlockAchievement,
} from '../services/rewardService';
import {
  decomposeTaskWithAI,
  proposeSmartSchedule,
  scoreAndPrioritizeTasks,
} from '../services/taskIntelligenceService';
import { AppError, endOfDay, getDayKey, startOfDay } from '../utils/appHelpers';

async function validateScheduleBlock(
  userId: string,
  startValue?: string | Date | null,
  endValue?: string | Date | null,
  excludeTaskId?: string
) {
  if (!startValue && !endValue) return;
  if (!startValue || !endValue) {
    throw new AppError('Add both a start and end time for a scheduled block.', 400, 'INCOMPLETE_SCHEDULE_BLOCK');
  }
  const start = new Date(startValue);
  const end = new Date(endValue);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end || start.toDateString() !== end.toDateString()) {
    throw new AppError('Choose a valid start and end time on the same day.', 400, 'INVALID_SCHEDULE_BLOCK');
  }
  const filter: Record<string, unknown> = {
    userId,
    status: 'pending',
    scheduledStart: { $lt: end },
    scheduledEnd: { $gt: start },
  };
  if (excludeTaskId) filter._id = { $ne: excludeTaskId };
  const conflict = await Task.findOne(filter).select('title');
  if (conflict) {
    throw new AppError(`This time overlaps "${conflict.title}". Choose another time.`, 409, 'SCHEDULE_CONFLICT');
  }
}

const breakdownRequests = new Map<string, ReturnType<typeof decomposeTaskWithAI>>();

export async function listTasks(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const { view, category, priority, status, search, sort } = req.query;

    const filter: Record<string, unknown> = { userId };

    if (category && category !== 'All') filter.category = category;
    if (priority && priority !== 'All') filter.priority = priority;
    if (status && status !== 'All') filter.status = status;

    if (view === 'today') {
      filter.$or = [
        { dueDate: { $gte: startOfDay(), $lte: endOfDay() } },
        { taskType: 'consistency' },
      ];
    } else if (view === 'upcoming') {
      filter.dueDate = { $gt: endOfDay() };
      filter.status = 'pending';
    } else if (view === 'completed') {
      filter.status = 'completed';
    } else if (view === 'inbox') {
      filter.isInbox = true;
      filter.status = 'pending';
    }

    if (typeof search === 'string' && search.trim()) {
      filter.$and = [
        {
          $or: [
            { title: { $regex: search.trim(), $options: 'i' } },
            { description: { $regex: search.trim(), $options: 'i' } },
          ],
        },
      ];
    }

    let sortObj: Record<string, 1 | -1> = { dueDate: 1, createdAt: -1 };
    if (sort === 'priority') sortObj = { priority: 1, dueDate: 1 };
    if (sort === 'newest') sortObj = { createdAt: -1 };
    if (sort === 'duration') sortObj = { estimatedMinutes: -1 };

    const [tasks, allUserTasks, todaySessions] = await Promise.all([
      Task.find(filter).sort(sortObj),
      Task.find({ userId }),
      FocusSession.find({
        userId,
        status: 'completed',
        completedAt: { $gte: startOfDay() },
      }),
    ]);

    const todayKey = getDayKey();
    const insights = scoreAndPrioritizeTasks(allUserTasks, req.user!);
    const enriched = tasks.map((t) => {
      const intel = insights.get(t._id.toString());
      const tId = t._id.toString();
      const matchingToday = todaySessions.filter((s) => s.taskId?.toString() === tId);
      const historyEntry = (t.dailyCompletionHistory || []).find((h) => h.dateKey === todayKey);
      const sessionMinutesToday = matchingToday.reduce(
        (sum, s) => sum + (s.actualDuration || s.actualMinutes || 0),
        0
      );
      const todayFocusMinutes = Math.max(sessionMinutesToday, historyEntry?.focusMinutes || 0);
      const todaySessionsCount = Math.max(matchingToday.length, historyEntry?.sessionsCount || 0);
      const isConsistency = t.taskType === 'consistency';
      const completedToday = isConsistency
        ? Boolean(historyEntry)
        : t.status === 'completed';

      return {
        ...t.toObject(),
        ...(isConsistency ? { dueDate: startOfDay() } : {}),
        taskType: t.taskType || 'normal',
        requiredDailyFocusMinutes: t.requiredDailyFocusMinutes || 15,
        requiredDailySessions: t.requiredDailySessions || 1,
        todayFocusMinutes,
        todaySessionsCount,
        completedToday,
        rewardAmount: isConsistency
          ? REWARD_CONFIG.DAILY_CONSISTENCY_COINS
          : REWARD_CONFIG.NORMAL_TASK_COINS,
        priorityScore: intel?.priorityScore ?? 50,
        suggestedPriority: intel?.suggestedPriority ?? t.priority,
        effectivePriority: intel?.effectivePriority ?? t.priority,
        priorityReason: intel?.priorityReason ?? '',
        blockedByTitle: intel?.blockedByTitle,
      };
    });

    if (sort === 'smart' || sort === 'priority') {
      enriched.sort((a, b) => b.priorityScore - a.priorityScore);
    }

    res.json({ success: true, tasks: enriched });
  } catch (err) {
    next(err);
  }
}

export async function createTask(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const dueDate = req.body.dueDate ? new Date(req.body.dueDate) : new Date();

    if (req.body.dependsOnTaskId) {
      const dep = await Task.findOne({ _id: req.body.dependsOnTaskId, userId });
      if (!dep) throw new AppError('Dependency task not found', 404, 'TASK_NOT_FOUND');
    }

    const taskType = req.body.taskType === 'consistency' ? 'consistency' : 'normal';
    const isConsistency = taskType === 'consistency';
    const isRecurring = isConsistency ? true : Boolean(req.body.isRecurring);
    const recurrencePattern = isConsistency
      ? 'daily'
      : isRecurring
      ? req.body.recurrencePattern === 'none'
        ? 'daily'
        : req.body.recurrencePattern
      : 'none';

    await validateScheduleBlock(userId, req.body.scheduledStart, req.body.scheduledEnd);

    const task = await Task.create({
      userId,
      title: req.body.title,
      description: req.body.description || '',
      category: req.body.category,
      priority: req.body.priority,
      taskType,
      requiredDailyFocusMinutes: req.body.requiredDailyFocusMinutes ?? 15,
      requiredDailySessions: req.body.requiredDailySessions ?? 1,
      dueDate,
      estimatedMinutes: req.body.estimatedMinutes,
      isRecurring,
      recurrencePattern,
      isProjectMilestone: Boolean(req.body.isProjectMilestone),
      isInbox: Boolean(req.body.isInbox),
      isCalendarCommitment: Boolean(req.body.isCalendarCommitment),
      scheduledStart: req.body.scheduledStart ? new Date(req.body.scheduledStart) : undefined,
      scheduledEnd: req.body.scheduledEnd ? new Date(req.body.scheduledEnd) : undefined,
      dependsOnTaskId: req.body.dependsOnTaskId || undefined,
      userPriorityOverride: Boolean(req.body.userPriorityOverride),
    });

    res.status(201).json({ success: true, task });
  } catch (err) {
    next(err);
  }
}

export async function updateTask(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const task = await Task.findOne({ _id: req.params.id, userId });
    if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');

    const allowed = [
      'title',
      'description',
      'category',
      'priority',
      'taskType',
      'requiredDailyFocusMinutes',
      'requiredDailySessions',
      'status',
      'dueDate',
      'estimatedMinutes',
      'isRecurring',
      'recurrencePattern',
      'isProjectMilestone',
      'isInbox',
      'isCalendarCommitment',
      'userPriorityOverride',
      'isManuallyLocked',
      'actualMinutes',
    ] as const;

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        (task as unknown as Record<string, unknown>)[key] =
          key === 'dueDate' ? new Date(req.body[key]) : req.body[key];
      }
    }

    if (req.body.dependsOnTaskId !== undefined) {
      if (req.body.dependsOnTaskId === task._id.toString()) {
        throw new AppError('A task cannot depend on itself', 400, 'SELF_DEPENDENCY');
      }
      task.dependsOnTaskId = req.body.dependsOnTaskId || undefined;
    }
    if (req.body.scheduledStart !== undefined) {
      task.scheduledStart = req.body.scheduledStart ? new Date(req.body.scheduledStart) : undefined;
      task.startReminderSentAt = undefined;
      task.endReminderSentAt = undefined;
    }
    if (req.body.scheduledEnd !== undefined) {
      task.scheduledEnd = req.body.scheduledEnd ? new Date(req.body.scheduledEnd) : undefined;
      task.endReminderSentAt = undefined;
    }
    if (req.body.scheduledStart !== undefined || req.body.scheduledEnd !== undefined) {
      await validateScheduleBlock(
        userId,
        task.scheduledStart,
        task.scheduledEnd,
        task._id.toString()
      );
    }
    if (req.body.isManuallyLocked === true && (!task.scheduledStart || !task.scheduledEnd)) {
      throw new AppError('Schedule a time block before locking it.', 400, 'SCHEDULE_REQUIRED_TO_LOCK');
    }

    await task.save();
    res.json({ success: true, task });
  } catch (err) {
    next(err);
  }
}

export async function deleteTask(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const deleted = await Task.findOneAndDelete({ _id: req.params.id, userId: req.userId! });
    if (!deleted) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    res.json({ success: true, message: 'Task removed.' });
  } catch (err) {
    next(err);
  }
}

export async function completeTask(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const actualMinutes = Number(req.body?.actualMinutes) || undefined;
    const existingTask = await Task.findOne({ _id: req.params.id, userId });
    if (!existingTask) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    if (existingTask.isCalendarCommitment) throw new AppError('Calendar commitments are busy blocks, not completion tasks.', 400, 'CALENDAR_COMMITMENT_NOT_COMPLETABLE');

    const todayKey = getDayKey();

    // Type B: Daily Consistency Tasks require meeting today's focus duration/session target
    if (existingTask.taskType === 'consistency') {
      const existingHistory = (existingTask.dailyCompletionHistory || []).find(
        (h) => h.dateKey === todayKey
      );
      if (existingHistory) {
        return res.json({
          success: true,
          alreadyCompleted: true,
          alreadyCompletedToday: true,
          coinsAwarded: 0,
          task: existingTask,
        });
      }

      const todaySessions = await FocusSession.find({
        userId,
        taskId: existingTask._id,
        status: 'completed',
        completedAt: { $gte: startOfDay() },
      });

      const focusMinutesToday = todaySessions.reduce(
        (sum, s) => sum + (s.actualDuration || s.actualMinutes || 0),
        0
      );
      const requiredMinutes = existingTask.requiredDailyFocusMinutes || 15;
      const requiredSessions = existingTask.requiredDailySessions || 1;

      if (todaySessions.length < requiredSessions || focusMinutesToday < requiredMinutes) {
        throw new AppError(
          `Complete ${requiredMinutes}m across ${requiredSessions} focus session(s) for "${existingTask.title}" today (${focusMinutesToday}/${requiredMinutes}m, ${todaySessions.length}/${requiredSessions} sessions done).`,
          400,
          'DAILY_REQUIREMENT_NOT_MET'
        );
      }

      const rewardRes = await awardDailyConsistencyReward({
        userId,
        taskId: existingTask._id,
        taskTitle: existingTask.title,
        dateKey: todayKey,
      });

      const coinsAwarded = rewardRes.awarded;
      const walletBalance = rewardRes.wallet.balance;

      existingTask.dailyCompletionHistory.push({
        dateKey: todayKey,
        completedAt: new Date(),
        focusMinutes: focusMinutesToday,
        sessionsCount: todaySessions.length,
        rewardClaimed: coinsAwarded > 0,
        coinsAwarded,
        focusSessionIds: todaySessions.map((s) => s._id.toString()),
      });
      existingTask.completedAt = new Date();
      existingTask.coinsAwarded = (existingTask.coinsAwarded || 0) + coinsAwarded;
      await existingTask.save();

      const world = await recordPositiveActivity({
        userId,
        type: 'task',
        qualifiesForStreak: true,
        dateKey: todayKey,
      });

      return res.json({
        success: true,
        alreadyCompleted: false,
        alreadyCompletedToday: false,
        task: existingTask,
        coinsAwarded,
        walletBalance,
        world,
      });
    }

    // Type A: Normal Tasks -> +2 coins once per task
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, userId, status: { $ne: 'completed' } },
      {
        $set: {
          status: 'completed',
          completedAt: new Date(),
        },
      },
      { returnDocument: 'after' }
    );

    if (!task) {
      return res.json({
        success: true,
        alreadyCompleted: true,
        coinsAwarded: 0,
        task: existingTask,
      });
    }

    if (actualMinutes && !task.actualMinutes) {
      task.actualMinutes = actualMinutes;
    }

    let coinsAwarded = 0;
    let walletBalance = 0;

    if (!task.rewardClaimed) {
      const rewardRes = await awardNormalTaskReward({
        userId,
        taskId: task._id,
        taskTitle: task.title,
        isSubtask: Boolean(task.parentTaskId),
      });
      coinsAwarded = rewardRes.awarded;
      walletBalance = rewardRes.wallet.balance;

      task.rewardClaimed = true;
      task.coinsAwarded = coinsAwarded;
    }
    await task.save();

    if (task.isRecurring && task.recurrencePattern !== 'none') {
      const nextDue = new Date(task.dueDate);
      if (task.recurrencePattern === 'weekly') {
        nextDue.setDate(nextDue.getDate() + 7);
      } else if (task.recurrencePattern === 'weekdays') {
        nextDue.setDate(nextDue.getDate() + (nextDue.getDay() === 5 ? 3 : 1));
      } else {
        nextDue.setDate(nextDue.getDate() + 1);
      }
      await Task.create({
        userId,
        title: task.title,
        description: task.description,
        category: task.category,
        priority: task.priority,
        taskType: 'normal',
        dueDate: nextDue,
        estimatedMinutes: task.estimatedMinutes,
        isRecurring: true,
        recurrencePattern: task.recurrencePattern,
        isProjectMilestone: false,
      });
    }

    // Normal task completion must NOT automatically grant daily consistency reward or daily streak
    const world = await recordPositiveActivity({
      userId,
      type: 'task',
      qualifiesForStreak: false,
      dateKey: todayKey,
    });
    await unlockAchievement({
      userId,
      key: 'first_task_seed',
      title: 'First Seed Planted',
      description: 'Completed your first productivity task in HABITERRA.',
      badgeColor: 'pink',
      coinsAwarded: 0,
    });

    if (task.parentTaskId) {
      const siblingCount = await Task.countDocuments({ userId, parentTaskId: task.parentTaskId });
      const completedSiblingCount = await Task.countDocuments({ userId, parentTaskId: task.parentTaskId, status: 'completed' });
      if (siblingCount > 0 && siblingCount === completedSiblingCount) {
        const parent = await Task.findOne({ _id: task.parentTaskId, userId }).select('title');
        if (parent) {
          await unlockAchievement({
            userId,
            key: `project_steps_complete_${task.parentTaskId.toString()}`,
            title: 'Project Built Step by Step',
            description: `Completed every approved subtask for "${parent.title}".`,
            badgeColor: 'forest',
            coinsAwarded: 0,
          });
        }
      }
    }
    if (task.scheduledStart) {
      const scheduledCompletions = await Task.find({ userId, scheduledStart: { $exists: true }, status: 'completed', completedAt: { $exists: true } }).select('completedAt').lean();
      const uniqueDays = new Set(scheduledCompletions.map((entry) => entry.completedAt?.toISOString().slice(0, 10)).filter(Boolean));
      if (scheduledCompletions.length >= 5 && uniqueDays.size >= 3) {
        await unlockAchievement({
          userId,
          key: 'plan_keeper',
          title: 'Plan Keeper',
          description: 'Completed scheduled tasks across multiple days.',
          badgeColor: 'sage',
          coinsAwarded: 15,
        });
      }
    }

    res.json({
      success: true,
      alreadyCompleted: false,
      task,
      coinsAwarded,
      walletBalance,
      world,
    });
  } catch (err) {
    next(err);
  }
}

export async function postponeTask(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const days = Math.max(1, Math.min(14, Number(req.body?.days) || 1));
    const task = await Task.findOne({ _id: req.params.id, userId, status: 'pending' });
    if (!task) throw new AppError('Pending task not found', 404, 'TASK_NOT_FOUND');

    const nextDue = new Date(Math.max(Date.now(), new Date(task.dueDate).getTime()));
    nextDue.setDate(nextDue.getDate() + days);

    task.dueDate = nextDue;
    task.postponedCount = (task.postponedCount || 0) + 1;
    task.scheduledStart = undefined;
    task.scheduledEnd = undefined;
    await task.save();

    res.json({
      success: true,
      task,
      message: `Moved due date by ${days} day(s) without penalty.`,
    });
  } catch (err) {
    next(err);
  }
}

export async function decomposeTask(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.userId! });
    if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    const dependency = task.dependsOnTaskId
      ? await Task.findOne({ _id: task.dependsOnTaskId, userId: req.userId! }).select('title')
      : null;
    const requestKey = `${req.userId}:${task._id}:${task.updatedAt.getTime()}`;
    let proposalRequest = breakdownRequests.get(requestKey);
    if (!proposalRequest) {
      proposalRequest = decomposeTaskWithAI({
        title: task.title,
        description: task.description,
        category: task.category,
        priority: task.priority,
        dueDate: task.dueDate,
        dependencyTitle: dependency?.title,
        estimatedMinutes: task.estimatedMinutes,
      });
      breakdownRequests.set(requestKey, proposalRequest);
    }
    let proposal;
    try {
      proposal = await proposalRequest;
    } finally {
      breakdownRequests.delete(requestKey);
    }

    res.json({
      success: true,
      parentTaskId: task._id.toString(),
      parentTitle: task.title,
      ...proposal,
    });
  } catch (err) {
    next(err);
  }
}

export async function approveSubtasks(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const parent = await Task.findOne({ _id: req.params.id, userId });
    if (!parent) throw new AppError('Parent task not found', 404, 'TASK_NOT_FOUND');

    const existingChildren = await Task.find({ userId, parentTaskId: parent._id }).select('title');
    const existingTitles = new Set(existingChildren.map((task) => task.title.trim().toLowerCase()));
    const suggestions = req.body.subtasks as Array<{
      title: string;
      description?: string;
      category: TaskCategory;
      estimatedMinutes: number;
      priority: TaskPriority;
      dependsOnIndex?: number | null;
    }>;
    if (suggestions.some((suggestion) => existingTitles.has(suggestion.title.trim().toLowerCase()))) {
      throw new AppError('One or more of these subtasks already exist under this task. Remove duplicates and try again.', 409, 'DUPLICATE_SUBTASK');
    }

    const created: Array<InstanceType<typeof Task>> = [];
    for (let index = 0; index < suggestions.length; index += 1) {
      const suggestion = suggestions[index];
      if (suggestion.dependsOnIndex !== undefined && suggestion.dependsOnIndex !== null && suggestion.dependsOnIndex >= index) {
        throw new AppError('Subtask dependencies must point to an earlier step.', 400, 'INVALID_SUBTASK_DEPENDENCY');
      }
      const predecessor: InstanceType<typeof Task> | undefined = suggestion.dependsOnIndex === undefined || suggestion.dependsOnIndex === null
        ? undefined
        : created[suggestion.dependsOnIndex];
      created.push(await Task.create({
        userId,
        title: suggestion.title,
        description: suggestion.description?.trim() || `Subtask of: ${parent.title}`,
        category: suggestion.category,
        priority: suggestion.priority,
        dueDate: parent.dueDate,
        estimatedMinutes: suggestion.estimatedMinutes,
        parentTaskId: parent._id,
        projectOrder: index + 1,
        dependsOnTaskId: predecessor?._id || (index === 0 ? parent.dependsOnTaskId : undefined),
      }));
    }

    res.status(201).json({
      success: true,
      subtasks: created,
      message: `Added ${created.length} approved subtasks to your task list.`,
    });
  } catch (err) {
    next(err);
  }
}

export async function proposeSchedule(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const targetDate = req.body?.targetDate ? new Date(req.body.targetDate) : new Date();
    if (Number.isNaN(targetDate.getTime())) throw new AppError('Choose a valid schedule date.', 400, 'INVALID_SCHEDULE_DATE');
    const [tasks, intel, checkIn] = await Promise.all([
      Task.find({ userId }),
      generateProductivityIntelligence(userId),
      ConsistencyLog.findOne({ userId }).sort({ dateKey: -1 }).select('energyLevel'),
    ]);

    const proposal = proposeSmartSchedule({
      tasks,
      user: req.user!,
      historicalDurationFactor: intel.metrics.durationCalibrationSlope || 1,
      energyLevel: checkIn?.energyLevel ?? 3,
      targetDate,
    });

    res.json({ success: true, ...proposal });
  } catch (err) {
    next(err);
  }
}

export async function applySchedule(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.userId!;
    const blocks: Array<{ taskId: string; scheduledStart: string; scheduledEnd: string }> =
      req.body.blocks;

    const intervals = blocks.map((block) => ({
      ...block,
      start: new Date(block.scheduledStart),
      end: new Date(block.scheduledEnd),
    }));
    if (intervals.some(({ start, end }) => Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end || start.toDateString() !== end.toDateString())) {
      throw new AppError('Each scheduled block needs a valid start and end on the same day.', 400, 'INVALID_SCHEDULE_BLOCK');
    }
    if (intervals.some(({ start }) => start.toDateString() !== intervals[0].start.toDateString())) {
      throw new AppError('Generate one day of schedule at a time.', 400, 'MIXED_SCHEDULE_DATES');
    }
    if (new Set(intervals.map((block) => block.taskId)).size !== intervals.length) {
      throw new AppError('A task can only have one proposed block per schedule.', 400, 'DUPLICATE_SCHEDULE_TASK');
    }
    const chronological = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
    for (let index = 1; index < chronological.length; index += 1) {
      if (chronological[index].start < chronological[index - 1].end) {
        throw new AppError('Proposed schedule blocks overlap. Review the schedule and try again.', 409, 'SCHEDULE_CONFLICT');
      }
    }

    const taskIds = intervals.map((block) => block.taskId);
    const [eligibleTasks, fixedBlocks] = await Promise.all([
      Task.find({ _id: { $in: taskIds }, userId, status: 'pending' }).select('_id isManuallyLocked'),
      Task.find({
        userId,
        status: 'pending',
        $or: [{ isManuallyLocked: true }, { isCalendarCommitment: true }],
        scheduledStart: { $lt: chronological[chronological.length - 1].end },
        scheduledEnd: { $gt: chronological[0].start },
      }).select('title scheduledStart scheduledEnd'),
    ]);
    if (eligibleTasks.length !== intervals.length) {
      throw new AppError('One or more tasks changed while you were reviewing this schedule. Generate a fresh proposal.', 409, 'SCHEDULE_STALE');
    }
    if (eligibleTasks.some((task) => task.isManuallyLocked)) {
      throw new AppError('Manually locked blocks cannot be changed by a generated schedule.', 409, 'SCHEDULE_BLOCK_LOCKED');
    }
    const hasFixedConflict = intervals.some((block) => fixedBlocks.some((fixed) =>
      block.start.getTime() < fixed.scheduledEnd!.getTime() && block.end.getTime() > fixed.scheduledStart!.getTime()
    ));
    if (hasFixedConflict) {
      throw new AppError('A proposed block conflicts with a locked block or calendar commitment.', 409, 'SCHEDULE_CONFLICT');
    }

    const scheduleDayStart = startOfDay(intervals[0].start);
    const scheduleDayEnd = endOfDay(intervals[0].start);
    await Task.updateMany(
      {
        userId,
        status: 'pending',
        isManuallyLocked: { $ne: true },
        isCalendarCommitment: { $ne: true },
        scheduledStart: { $gte: scheduleDayStart, $lte: scheduleDayEnd },
      },
      { $unset: { scheduledStart: 1, scheduledEnd: 1, startReminderSentAt: 1, endReminderSentAt: 1 } }
    );

    const updated = [];
    for (const block of intervals) {
      const task = await Task.findOneAndUpdate(
        { _id: block.taskId, userId, status: 'pending', isManuallyLocked: { $ne: true } },
        {
          $set: {
            scheduledStart: block.start,
            scheduledEnd: block.end,
          },
          $unset: { startReminderSentAt: 1, endReminderSentAt: 1 },
        },
        { returnDocument: 'after' }
      );
      if (task) updated.push(task);
    }

    res.json({
      success: true,
      updatedCount: updated.length,
      tasks: updated,
      message: `Saved ${updated.length} scheduled study block(s).`,
    });
  } catch (err) {
    next(err);
  }
}
