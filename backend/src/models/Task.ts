import mongoose, { Document, Schema, Types } from 'mongoose';

export type TaskCategory =
  | 'Academics'
  | 'DSA'
  | 'Development'
  | 'Aptitude'
  | 'Projects'
  | 'Personal'
  | 'Home'
  | 'Health'
  | 'Social'
  | 'Finance'
  | 'Hobbies'
  | 'Life Admin';

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'pending' | 'completed' | 'missed';
export type TaskType = 'normal' | 'consistency';

export interface IDailyCompletionEntry {
  dateKey: string;
  completedAt: Date;
  focusMinutes: number;
  sessionsCount: number;
  rewardClaimed: boolean;
  coinsAwarded: number;
  focusSessionIds: string[];
}

export interface ITask extends Document {
  userId: Types.ObjectId;
  title: string;
  description: string;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  taskType: TaskType;
  requiredDailyFocusMinutes: number;
  requiredDailySessions: number;
  dailyCompletionHistory: IDailyCompletionEntry[];
  dueDate: Date;
  estimatedMinutes: number;
  isRecurring: boolean;
  recurrencePattern: 'none' | 'daily' | 'weekdays' | 'weekly';
  isProjectMilestone: boolean;
  isInbox: boolean;
  isCalendarCommitment: boolean;
  calendarProviderEventId?: string;
  googleCalendarEventId?: string;
  googleCalendarSnapshot?: string;
  endReminderSentAt?: Date;
  startReminderSentAt?: Date;
  dependsOnTaskId?: Types.ObjectId;
  parentTaskId?: Types.ObjectId;
  projectOrder: number;
  postponedCount: number;
  scheduledStart?: Date;
  scheduledEnd?: Date;
  actualMinutes?: number;
  userPriorityOverride?: boolean;
  isManuallyLocked: boolean;
  completedAt?: Date;
  rewardClaimed: boolean;
  coinsAwarded: number;
  createdAt: Date;
  updatedAt: Date;
}

const taskSchema = new Schema<ITask>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    category: {
      type: String,
      enum: ['Academics', 'DSA', 'Development', 'Aptitude', 'Projects', 'Personal', 'Home', 'Health', 'Social', 'Finance', 'Hobbies', 'Life Admin'],
      default: 'Academics',
      index: true,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'missed'],
      default: 'pending',
      index: true,
    },
    taskType: {
      type: String,
      enum: ['normal', 'consistency'],
      default: 'normal',
      index: true,
    },
    requiredDailyFocusMinutes: { type: Number, default: 15, min: 1, max: 480 },
    requiredDailySessions: { type: Number, default: 1, min: 1, max: 10 },
    dailyCompletionHistory: {
      type: [
        {
          dateKey: { type: String, required: true },
          completedAt: { type: Date, required: true, default: Date.now },
          focusMinutes: { type: Number, default: 0 },
          sessionsCount: { type: Number, default: 0 },
          rewardClaimed: { type: Boolean, default: false },
          coinsAwarded: { type: Number, default: 0 },
          focusSessionIds: { type: [String], default: [] },
        },
      ],
      default: [],
    },
    dueDate: { type: Date, required: true, index: true },
    estimatedMinutes: { type: Number, default: 30, min: 5, max: 480 },
    isRecurring: { type: Boolean, default: false },
    recurrencePattern: {
      type: String,
      enum: ['none', 'daily', 'weekdays', 'weekly'],
      default: 'none',
    },
    isProjectMilestone: { type: Boolean, default: false },
    isInbox: { type: Boolean, default: false, index: true },
    isCalendarCommitment: { type: Boolean, default: false },
    calendarProviderEventId: { type: String, index: true },
    googleCalendarEventId: { type: String },
    googleCalendarSnapshot: { type: String },
    endReminderSentAt: { type: Date },
    startReminderSentAt: { type: Date },
    dependsOnTaskId: { type: Schema.Types.ObjectId, ref: 'Task' },
    parentTaskId: { type: Schema.Types.ObjectId, ref: 'Task' },
    projectOrder: { type: Number, default: 0, min: 0 },
    postponedCount: { type: Number, default: 0, min: 0 },
    scheduledStart: { type: Date },
    scheduledEnd: { type: Date },
    actualMinutes: { type: Number, min: 1, max: 600 },
    userPriorityOverride: { type: Boolean, default: false },
    isManuallyLocked: { type: Boolean, default: false },
    completedAt: { type: Date },
    rewardClaimed: { type: Boolean, default: false },
    coinsAwarded: { type: Number, default: 0 },
  },
  { timestamps: true }
);

taskSchema.index({ userId: 1, status: 1, dueDate: 1 });

export const Task = mongoose.model<ITask>('Task', taskSchema);
