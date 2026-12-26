import { z } from 'zod';

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
    email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must include at least one letter')
      .regex(/[0-9]/, 'Password must include at least one number'),
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((val) => val === true, {
      message: 'You must accept the terms to continue',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional().default(true),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(10, 'Reset token is required'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must include a letter')
      .regex(/[0-9]/, 'Password must include a number'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const onboardingSchema = z.object({
  step: z.number().int().min(1).max(8).optional(),
  fullName: z.string().trim().min(2).max(100).optional(),
  college: z.string().trim().max(140).optional(),
  course: z.string().trim().max(120).optional(),
  academicYear: z.string().trim().max(40).optional(),
  avatarUrl: z.string().max(500).optional(),
  goals: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  availability: z
    .object({
      dailyHours: z.number().min(0.5).max(16),
      preferredTiming: z.enum(['morning', 'afternoon', 'evening', 'night', 'flexible']),
      focusLength: z.number().int().min(10).max(90),
    })
    .optional(),
  firstGoals: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        category: z
          .enum(['Academics', 'DSA', 'Development', 'Aptitude', 'Projects', 'Personal', 'Home', 'Health', 'Social', 'Finance', 'Hobbies', 'Life Admin'])
          .optional()
          .default('Academics'),
        estimatedMinutes: z.number().int().min(5).max(240).optional().default(30),
      })
    )
    .max(5)
    .optional(),
  worldTheme: z.string().trim().min(2).max(60).optional(),
  worldName: z.string().trim().min(2).max(80).optional(),
  onboardingCompleted: z.boolean().optional(),
  tutorialCompleted: z.boolean().optional(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title is required').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  category: z
    .enum(['Academics', 'DSA', 'Development', 'Aptitude', 'Projects', 'Personal', 'Home', 'Health', 'Social', 'Finance', 'Hobbies', 'Life Admin'])
    .default('Academics'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  taskType: z.enum(['normal', 'consistency']).optional().default('normal'),
  requiredDailyFocusMinutes: z.number().int().min(1).max(480).optional().default(15),
  requiredDailySessions: z.number().int().min(1).max(10).optional().default(1),
  dueDate: z.string().or(z.date()).optional(),
  estimatedMinutes: z.number().int().min(5).max(480).default(30),
  isRecurring: z.boolean().optional().default(false),
  recurrencePattern: z
    .enum(['none', 'daily', 'weekdays', 'weekly'])
    .optional()
    .default('none'),
  isProjectMilestone: z.boolean().optional().default(false),
  isInbox: z.boolean().optional().default(false),
  isCalendarCommitment: z.boolean().optional().default(false),
  scheduledStart: z.string().nullable().optional(),
  scheduledEnd: z.string().nullable().optional(),
  dependsOnTaskId: z.string().optional().nullable(),
  userPriorityOverride: z.boolean().optional().default(false),
  isManuallyLocked: z.boolean().optional().default(false),
  actualMinutes: z.number().int().min(1).max(600).optional(),
});

export const updateTaskSchema = createTaskSchema.partial().extend({
  status: z.enum(['pending', 'completed', 'missed']).optional(),
  scheduledStart: z.string().nullable().optional(),
  scheduledEnd: z.string().nullable().optional(),
});

export const approveSubtasksSchema = z.object({
  subtasks: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        description: z.string().trim().max(400).optional(),
        category: z.enum([
          'Academics',
          'DSA',
          'Development',
          'Aptitude',
          'Projects',
          'Personal',
          'Home',
          'Health',
          'Social',
          'Finance',
          'Hobbies',
          'Life Admin',
        ]),
        estimatedMinutes: z.number().int().min(5).max(240),
        priority: z.enum(['low', 'medium', 'high']).default('medium'),
        sequence: z.number().int().min(1).max(8).optional(),
        dependsOnIndex: z.number().int().min(0).max(7).nullable().optional(),
      })
    )
    .min(1)
    .max(8)
    .superRefine((subtasks, ctx) => {
      const titles = new Set<string>();
      subtasks.forEach((subtask, index) => {
        const normalizedTitle = subtask.title.trim().toLowerCase();
        if (titles.has(normalizedTitle)) {
          ctx.addIssue({ code: 'custom', path: [index, 'title'], message: 'Subtask titles must be unique.' });
        }
        titles.add(normalizedTitle);
        if (subtask.dependsOnIndex !== undefined && subtask.dependsOnIndex !== null && subtask.dependsOnIndex >= index) {
          ctx.addIssue({ code: 'custom', path: [index, 'dependsOnIndex'], message: 'Dependencies must reference an earlier subtask.' });
        }
      });
    }),
});

export const applyScheduleSchema = z.object({
  blocks: z
    .array(
      z.object({
        taskId: z.string().min(1),
        scheduledStart: z.string().datetime({ offset: true }),
        scheduledEnd: z.string().datetime({ offset: true }),
      })
    )
    .min(1)
    .max(20),
});

export const dailyCheckInSchema = z.object({
  energyLevel: z.number().int().min(1).max(5),
  sleepHours: z.number().min(0).max(16),
  stressLevel: z.number().int().min(1).max(5),
  workloadLevel: z.number().int().min(1).max(5),
  checkInNote: z.string().trim().max(400).optional().default(''),
});

export const createLearningTopicSchema = z.object({
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(2).max(140),
  notes: z.string().trim().max(20000).optional().default(''),
});

export const updateLearningNoteSchema = z.object({
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(2).max(140),
  notes: z.string().trim().min(1).max(20000),
});

export const createFlashcardSchema = z.object({
  front: z.string().trim().min(2).max(300),
  back: z.string().trim().min(1).max(1000),
});

export const reviewFlashcardSchema = z.object({
  quality: z.number().int().min(0).max(5),
});

export const recordQuizSchema = z.object({
  quizType: z.enum(['immediate', 'delayed']),
  totalQuestions: z.number().int().min(1).max(100),
  correctCount: z.number().int().min(0).max(100),
});

export const startFocusSchema = z.object({
  taskId: z.string().min(1, 'Please select a task for your focus session'),
  title: z.string().trim().min(2, 'Session title is required').max(160).optional(),
  category: z
    .enum(['Academics', 'DSA', 'Development', 'Aptitude', 'Projects', 'Personal', 'Home', 'Health', 'Social', 'Finance', 'Hobbies', 'Life Admin'])
    .optional(),
  plannedMinutes: z.number().int().min(1).max(180).optional(),
  selectedDuration: z.number().int().min(1).max(180).optional(),
}).refine((val) => (val.plannedMinutes ?? val.selectedDuration) !== undefined, {
  message: 'Focus duration is required',
  path: ['plannedMinutes'],
});

export const interruptFocusSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

export const focusNotesSchema = z.object({ notes: z.string().trim().max(2000) });

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2000),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().min(40).max(200), auth: z.string().min(16).max(100) }),
});

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url().max(2000) });

export const purchaseSchema = z.object({
  itemSlug: z.string().min(1, 'Item slug is required'),
  quantity: z.number().int().min(1).max(20).default(1),
  idempotencyKey: z.string().min(6).max(120).optional(),
});

const quarterGridCoord = z
  .number()
  .min(0)
  .max(35)
  .refine((v) => Math.abs(v * 4 - Math.round(v * 4)) < 1e-6, {
    message: 'Coordinate must align to the 0.25-tile placement grid',
  });

export const placeInventorySchema = z.object({
  x: quarterGridCoord,
  y: quarterGridCoord,
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional().default(0),
});

export const updateWorldLayoutSchema = z.object({
  worldName: z.string().trim().min(2).max(80).optional(),
  objects: z.array(
    z.object({
      id: z.string().min(1),
      x: quarterGridCoord,
      y: quarterGridCoord,
      rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
    })
  ),
});

export const mentorChatSchema = z.object({
  message: z.string().trim().min(2, 'Message cannot be empty').max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(2000),
      })
    )
    .max(12)
    .optional()
    .default([]),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  avatarUrl: z.string().max(500).optional(),
  college: z.string().trim().max(140).optional(),
  course: z.string().trim().max(120).optional(),
  academicYear: z.string().trim().max(40).optional(),
  goals: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  availability: z
    .object({
      dailyHours: z.number().min(0.5).max(16),
      preferredTiming: z.enum(['morning', 'afternoon', 'evening', 'night', 'flexible']),
      focusLength: z.number().int().min(10).max(90),
    })
    .optional(),
  notificationSettings: z
    .object({
      dailyReminders: z.boolean(),
      focusAlerts: z.boolean(),
      recoveryPrompts: z.boolean(),
      mentorDigest: z.boolean(),
    })
    .optional(),
  themePreference: z.enum(['warm-cream', 'sage-mist']).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must include a letter')
      .regex(/[0-9]/, 'Password must include a number'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
