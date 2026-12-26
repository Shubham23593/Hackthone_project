'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Download,
  Upload,
  Inbox,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  Flame,
  GitBranch,
  Layers,
  Loader2,
  Lock,
  LockOpen,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Timer as TimerIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '@/components/providers/AppProviders';
import { extractApiError, tasksApi } from '@/lib/api';
import type {
  ProposedScheduleBlock,
  SubtaskSuggestion,
  TaskCategory,
  TaskItem,
  TaskPriority,
  TaskType,
} from '@/types/habiterra';

const CATEGORIES: Array<'All' | TaskCategory> = [
  'All',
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
];

const VIEWS = [
  { id: 'inbox', label: 'Quick Capture Inbox' },
  { id: 'all', label: 'All Tasks' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'projects', label: 'Projects & Milestones' },
  { id: 'schedule', label: 'Smart Schedule' },
] as const;

function calendarStamp(value: Date) {
  return value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function downloadCalendar(tasks: TaskItem[]) {
  const events = tasks.filter((t) => t.status === 'pending' && t.scheduledStart && t.scheduledEnd).map((t) => [
    'BEGIN:VEVENT', `UID:${t._id}@habiterra`, `DTSTAMP:${calendarStamp(new Date())}`,
    `DTSTART:${calendarStamp(new Date(t.scheduledStart!))}`, `DTEND:${calendarStamp(new Date(t.scheduledEnd!))}`,
    `SUMMARY:${t.title.replace(/[\\,;]/g, ' ')}`, `DESCRIPTION:${(t.description || t.category).replace(/[\\,;]/g, ' ')}`, 'END:VEVENT',
  ].join('\r\n'));
  const blob = new Blob([`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//HABITERRA//Planner//EN\r\n${events.join('\r\n')}\r\nEND:VCALENDAR`], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'habiterra-plan.ics'; anchor.click(); URL.revokeObjectURL(url);
}

function parseIcsDate(raw: string) {
  const value = raw.trim();
  const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!match) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00', utc] = match;
  return new Date(utc ? `${y}-${mo}-${d}T${h}:${mi}:${s}Z` : `${y}-${mo}-${d}T${h}:${mi}:${s}`);
}

function localDateTimeInput(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function dateOnlyLocal(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function TasksPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [view, setView] = useState<(typeof VIEWS)[number]['id']>('all');
  const [category, setCategory] = useState<'All' | TaskCategory>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('smart');
  const [scheduleDate, setScheduleDate] = useState(() => dateOnlyLocal(new Date()));
  const [calendarMode, setCalendarMode] = useState<'day' | 'week' | 'month'>('week');
  const [calendarDate, setCalendarDate] = useState(() => new Date());

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [deleteConfirmTask, setDeleteConfirmTask] = useState<TaskItem | null>(null);

  // AI Task Decomposition Review Modal
  const [decomposeParent, setDecomposeParent] = useState<{ id: string; title: string; source: string } | null>(null);
  const [draftSubtasks, setDraftSubtasks] = useState<SubtaskSuggestion[]>([]);

  // Smart Schedule Proposal State
  const [scheduleProposal, setScheduleProposal] = useState<{
    blocks: ProposedScheduleBlock[];
    unscheduled: Array<{ taskId: string; title: string; reason: string }>;
    totalScheduledMinutes: number;
    availableBudgetMinutes: number;
  } | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [formCategory, setFormCategory] = useState<TaskCategory>('Academics');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [taskType, setTaskType] = useState<TaskType>('normal');
  const [requiredDailyFocusMinutes, setRequiredDailyFocusMinutes] = useState(15);
  const [requiredDailySessions, setRequiredDailySessions] = useState(1);
  const [userPriorityOverride, setUserPriorityOverride] = useState(false);
  const [dependsOnTaskId, setDependsOnTaskId] = useState('');
  const [dueDate, setDueDate] = useState(() => dateOnlyLocal(new Date()));
  const [scheduledStartInput, setScheduledStartInput] = useState('');
  const [scheduledEndInput, setScheduledEndInput] = useState('');
  const [lockSchedule, setLockSchedule] = useState(false);
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrencePattern, setRecurrencePattern] = useState<'daily' | 'weekdays' | 'weekly'>('daily');
  const [isProjectMilestone, setIsProjectMilestone] = useState(false);
  const [quickCapture, setQuickCapture] = useState('');

  const tasksQuery = useQuery({
    queryKey: ['tasks', view, category, priorityFilter, search, sort],
    queryFn: () =>
      tasksApi.list({
        view: view === 'calendar' || view === 'schedule' || view === 'projects' ? 'all' : view,
        category,
        priority: priorityFilter,
        search,
        sort,
      }),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['wallet'] });
    queryClient.invalidateQueries({ queryKey: ['analytics-weekly'] });
    queryClient.invalidateQueries({ queryKey: ['analytics-intelligence'] });
    queryClient.invalidateQueries({ queryKey: ['next-task-suggestion'] });
  };

  const createMutation = useMutation({
    mutationFn: tasksApi.create,
    onSuccess: () => {
      invalidateAll();
      setModalOpen(false);
      pushToast('Task added to your planner!');
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<TaskItem> }) =>
      tasksApi.update(id, payload),
    onSuccess: () => {
      invalidateAll();
      setModalOpen(false);
      setEditingTask(null);
      pushToast('Task updated.');
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const completeMutation = useMutation({
    mutationFn: tasksApi.complete,
    onSuccess: (res) => {
      invalidateAll();
      if (!res.alreadyCompleted) {
        if (res.coinsAwarded > 0) {
          pushToast(`Completed! +${res.coinsAwarded} HABITERRA Coins earned.`);
        } else {
          pushToast('Task marked complete (reward already claimed).', 'info');
        }
      }
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const postponeMutation = useMutation({
    mutationFn: (id: string) => tasksApi.postpone(id, 1),
    onSuccess: (res) => {
      invalidateAll();
      pushToast(res.message, 'info');
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const decomposeMutation = useMutation({
    mutationFn: (id: string) => tasksApi.decompose(id),
    onSuccess: (res) => {
      setDecomposeParent({ id: res.parentTaskId, title: res.parentTitle, source: res.source });
      setDraftSubtasks(res.subtasks);
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const approveSubtasksMutation = useMutation({
    mutationFn: () => tasksApi.approveSubtasks(decomposeParent!.id, draftSubtasks),
    onSuccess: (res) => {
      invalidateAll();
      setDecomposeParent(null);
      setDraftSubtasks([]);
      pushToast(res.message);
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const proposeScheduleMutation = useMutation({
    mutationFn: () => tasksApi.proposeSchedule(new Date(`${scheduleDate}T12:00:00`).toISOString()),
    onSuccess: (res) => {
      setScheduleProposal({
        blocks: res.blocks,
        unscheduled: res.unscheduled,
        totalScheduledMinutes: res.totalScheduledMinutes,
        availableBudgetMinutes: res.availableBudgetMinutes,
      });
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const applyScheduleMutation = useMutation({
    mutationFn: () =>
      tasksApi.applySchedule(
        (scheduleProposal?.blocks || []).map((b) => ({
          taskId: b.taskId,
          scheduledStart: b.scheduledStart,
          scheduledEnd: b.scheduledEnd,
        }))
      ),
    onSuccess: (res) => {
      invalidateAll();
      setScheduleProposal(null);
      pushToast(res.message);
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: tasksApi.delete,
    onSuccess: () => {
      invalidateAll();
      setDeleteConfirmTask(null);
      pushToast('Task deleted.', 'info');
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const captureMutation = useMutation({
    mutationFn: () => tasksApi.create({ title: quickCapture.trim(), category: 'Personal', priority: 'medium', estimatedMinutes: 30, isInbox: true }),
    onSuccess: () => { setQuickCapture(''); invalidateAll(); pushToast('Saved to your capture inbox.'); },
    onError: (e) => pushToast(extractApiError(e), 'error'),
  });

  const importCalendar = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    const unfolded = text.replace(/\r?\n[ \t]/g, '');
    const events = unfolded.split('BEGIN:VEVENT').slice(1).map((block) => {
      const lines = block.split(/\r?\n/); const values: Record<string, string> = {};
      for (const line of lines) { const colon = line.indexOf(':'); if (colon > 0) values[line.slice(0, colon).split(';')[0]] = line.slice(colon + 1); }
      const start = parseIcsDate(values.DTSTART || ''); const end = parseIcsDate(values.DTEND || '');
      return { title: (values.SUMMARY || 'Calendar commitment').replace(/\\n/g, ' ').replace(/\\,/g, ','), start, end };
    }).filter((e) => e.start && e.end && e.end > e.start);
    try {
      for (const event of events) await tasksApi.create({ title: event.title, description: 'Imported calendar commitment', category: 'Personal', priority: 'medium', dueDate: event.start!.toISOString(), estimatedMinutes: Math.max(5, Math.ceil((event.end!.getTime() - event.start!.getTime()) / 60_000)), scheduledStart: event.start!.toISOString(), scheduledEnd: event.end!.toISOString(), isCalendarCommitment: true });
      invalidateAll(); pushToast(`Imported ${events.length} calendar event(s).`);
    } catch (e) { pushToast(extractApiError(e), 'error'); }
  };

  const openNewModal = () => {
    setEditingTask(null);
    setTitle('');
    setDescription('');
    setFormCategory('Academics');
    setFormPriority('medium');
    setTaskType('normal');
    setRequiredDailyFocusMinutes(15);
    setRequiredDailySessions(1);
    setUserPriorityOverride(false);
    setDependsOnTaskId('');
    setDueDate(dateOnlyLocal(new Date()));
    setScheduledStartInput('');
    setScheduledEndInput('');
    setLockSchedule(false);
    setEstimatedMinutes(30);
    setIsRecurring(false);
    setRecurrencePattern('daily');
    setIsProjectMilestone(false);
    setModalOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description);
    setFormCategory(task.category);
    setFormPriority(task.priority);
    setTaskType(task.taskType || 'normal');
    setRequiredDailyFocusMinutes(task.requiredDailyFocusMinutes || 15);
    setRequiredDailySessions(task.requiredDailySessions || 1);
    setUserPriorityOverride(Boolean(task.userPriorityOverride));
    setDependsOnTaskId(task.dependsOnTaskId || '');
    setDueDate(localDateTimeInput(task.dueDate).slice(0, 10));
    setScheduledStartInput(localDateTimeInput(task.scheduledStart));
    setScheduledEndInput(localDateTimeInput(task.scheduledEnd));
    setLockSchedule(Boolean(task.isManuallyLocked));
    setEstimatedMinutes(task.estimatedMinutes);
    setIsRecurring(task.isRecurring);
    setRecurrencePattern(
      task.recurrencePattern === 'none' ? 'daily' : task.recurrencePattern
    );
    setIsProjectMilestone(task.isProjectMilestone);
    setModalOpen(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (Boolean(scheduledStartInput) !== Boolean(scheduledEndInput)) {
      pushToast('Add both a start and end time for a scheduled block.', 'error');
      return;
    }
    const isConsistency = taskType === 'consistency';
    const payload = {
      title,
      description,
      category: formCategory,
      priority: formPriority,
      taskType,
      requiredDailyFocusMinutes: isConsistency ? Number(requiredDailyFocusMinutes) : 15,
      requiredDailySessions: isConsistency ? Number(requiredDailySessions) : 1,
      userPriorityOverride,
      dependsOnTaskId: dependsOnTaskId || null,
      dueDate: new Date(`${dueDate}T12:00:00`).toISOString(),
      estimatedMinutes: Number(estimatedMinutes),
      isRecurring: isConsistency ? true : isRecurring,
      recurrencePattern: isConsistency
        ? ('daily' as const)
        : isRecurring
        ? recurrencePattern
        : ('none' as const),
      isProjectMilestone,
      ...(scheduledStartInput && scheduledEndInput
        ? {
            scheduledStart: new Date(scheduledStartInput).toISOString(),
            scheduledEnd: new Date(scheduledEndInput).toISOString(),
          }
        : editingTask
        ? { scheduledStart: null, scheduledEnd: null }
        : {}),
      isManuallyLocked: Boolean(scheduledStartInput && scheduledEndInput && lockSchedule),
    };

    if (editingTask) {
      updateMutation.mutate({ id: editingTask._id, payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const calendarDays = useMemo(() => {
    const first = new Date(calendarDate);
    first.setHours(0, 0, 0, 0);
    let count = 1;
    if (calendarMode === 'week') {
      first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
      count = 7;
    } else if (calendarMode === 'month') {
      first.setDate(1);
      first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
      count = 42;
    }
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(first);
      date.setDate(first.getDate() + index);
      return date;
    });
  }, [calendarDate, calendarMode]);

  const tasks = tasksQuery.data || [];
  const pendingOptions = tasks.filter((t) => t.status === 'pending' && t._id !== editingTask?._id);
  const projectGroups = tasks.filter((parent) => tasks.some((child) => child.parentTaskId === parent._id)).map((parent) => ({ parent, children: tasks.filter((child) => child.parentTaskId === parent._id).sort((a, b) => (a.projectOrder ?? 0) - (b.projectOrder ?? 0) || a.createdAt.localeCompare(b.createdAt)) }));

  const moveCalendarTask = (task: TaskItem, targetDay: Date) => {
    if (task.status !== 'pending' || task.isCalendarCommitment || task.isManuallyLocked) return;
    const start = task.scheduledStart ? new Date(task.scheduledStart) : new Date(targetDay);
    if (!task.scheduledStart) start.setHours(18, 0, 0, 0);
    else start.setFullYear(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate());
    const durationMinutes = task.scheduledStart && task.scheduledEnd
      ? Math.max(5, Math.round((new Date(task.scheduledEnd).getTime() - new Date(task.scheduledStart).getTime()) / 60_000))
      : task.estimatedMinutes;
    const end = new Date(start.getTime() + durationMinutes * 60_000);
    const hasConflict = tasks.some((other) => {
      if (other._id === task._id || !other.scheduledStart || !other.scheduledEnd || other.status !== 'pending') return false;
      const otherStart = new Date(other.scheduledStart).getTime();
      const otherEnd = new Date(other.scheduledEnd).getTime();
      return start.getTime() < otherEnd && end.getTime() > otherStart;
    });
    if (hasConflict) {
      pushToast('That time overlaps another scheduled block. Open the task and choose a different time.', 'error');
      return;
    }
    const due = new Date(targetDay);
    due.setHours(12, 0, 0, 0);
    updateMutation.mutate({
      id: task._id,
      payload: {
        dueDate: due.toISOString(),
        scheduledStart: start.toISOString(),
        scheduledEnd: end.toISOString(),
        isManuallyLocked: true,
      },
    });
  };

  const moveBreakdownStep = (from: number, to: number) => {
    setDraftSubtasks((previous) => {
      if (to < 0 || to >= previous.length) return previous;
      const next = [...previous];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      const oldIndexAtNewPosition = next.map((step) => previous.indexOf(step));
      return next.map((step, index) => {
        const oldDependency = step.dependsOnIndex;
        if (oldDependency === undefined || oldDependency === null) return { ...step, sequence: index + 1 };
        const newDependency = oldIndexAtNewPosition.indexOf(oldDependency);
        return {
          ...step,
          sequence: index + 1,
          dependsOnIndex: newDependency >= 0 && newDependency < index ? newDependency : null,
        };
      });
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="habiterra-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                onClick={() => {
                  setView(v.id);
                  if (v.id === 'schedule' && !scheduleProposal) {
                    proposeScheduleMutation.mutate();
                  }
                }}
                className={`rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  view === v.id
                    ? 'bg-[#244B3C] text-[#FFFDF9]'
                    : 'bg-[#F7F1E8] text-[#594536] hover:bg-[#D6BFA5]/35'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <button
            onClick={openNewModal}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#244B3C] px-5 py-2.5 text-sm font-semibold text-[#FFFDF9] hover:bg-[#19392E] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Task
          </button>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); if (quickCapture.trim()) captureMutation.mutate(); }} className="flex flex-col gap-2 rounded-2xl border border-[#D6BFA5]/60 bg-[#F7F1E8]/60 p-3 sm:flex-row">
          <div className="flex flex-1 items-center gap-2"><Inbox className="ml-1 h-4 w-4 shrink-0 text-[#907B67]" /><input value={quickCapture} onChange={(e) => setQuickCapture(e.target.value)} placeholder="Quick capture: save a task or reminder to sort later" className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm outline-none" /></div>
          <button disabled={!quickCapture.trim() || captureMutation.isPending} className="rounded-xl bg-[#244B3C] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Save to inbox</button>
          <label className="cursor-pointer rounded-xl border border-[#D6BFA5] bg-white px-3 py-2 text-center text-xs font-bold text-[#244B3C]"><Upload className="mr-1 inline h-3.5 w-3.5" />Import .ics<input type="file" accept=".ics,text/calendar" className="hidden" onChange={(e) => { void importCalendar(e.target.files?.[0]); e.currentTarget.value = ''; }} /></label>
          <button type="button" onClick={() => downloadCalendar(tasksQuery.data || [])} className="rounded-xl border border-[#D6BFA5] bg-white px-3 py-2 text-xs font-bold text-[#244B3C]"><Download className="mr-1 inline h-3.5 w-3.5" />Export .ics</button>
          <Link href="/settings" className="rounded-xl border border-[#D6BFA5] bg-white px-3 py-2 text-xs font-bold text-[#244B3C]">Reminder settings</Link>
        </form>

        {view !== 'schedule' && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#907B67]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks..."
                className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] pl-10 pr-4 py-2.5 text-sm"
              />
            </div>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as 'All' | TaskCategory)}
              className="rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3.5 py-2.5 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  Category: {c}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
              className="rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3.5 py-2.5 text-sm"
            >
              <option value="All">Priority: All</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3.5 py-2.5 text-sm"
            >
              <option value="smart">Sort: Smart Priority Engine</option>
              <option value="dueDate">Sort: Due Date</option>
              <option value="duration">Sort: Longest Duration</option>
              <option value="newest">Sort: Recently Created</option>
            </select>
          </div>
        )}
      </div>

      {/* Smart Schedule Sub-Tab */}
      {view === 'schedule' ? (
        <div className="habiterra-panel p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#244B3C] inline-flex items-center gap-2">
                <CalendarClock className="h-5 w-5" />
                Greedy Interval Smart Scheduler
              </h2>
              <p className="text-xs text-[#907B67]">
                Respects your daily study availability, existing scheduled blocks, dependencies, and 10-minute breaks. Proposals require your approval.
              </p>
            </div>
            <button
              onClick={() => proposeScheduleMutation.mutate()}
              disabled={proposeScheduleMutation.isPending}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#244B3C] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] cursor-pointer"
            >
              {proposeScheduleMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Generate Proposed Schedule
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#594536]">Plan date <input type="date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} className="rounded-xl border border-[#D6BFA5] bg-white px-3 py-2 text-xs" /></label>

          {scheduleProposal && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#F7F1E8] px-4 py-3 text-xs font-semibold text-[#594536] flex flex-wrap justify-between gap-2">
                <span>
                  Proposed Load: <strong>{scheduleProposal.totalScheduledMinutes} min</strong> /{' '}
                  {scheduleProposal.availableBudgetMinutes} min daily study budget
                </span>
                <span>{scheduleProposal.blocks.length} conflict-free block(s)</span>
              </div>

              {scheduleProposal.blocks.length === 0 ? (
                <p className="text-sm text-[#907B67]">
                  No eligible unblocked tasks fit into today’s remaining schedule window.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {scheduleProposal.blocks.map((block) => (
                    <div
                      key={block.taskId}
                      className="rounded-2xl border border-[#D6BFA5]/60 bg-[#FFFDF9] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-[#244B3C] px-2.5 py-0.5 text-[11px] font-bold text-[#FFFDF9]">
                            {new Date(block.scheduledStart).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            –{' '}
                            {new Date(block.scheduledEnd).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span className="font-bold text-sm text-[#244B3C]">{block.title}</span>
                        </div>
                        <p className="mt-1 text-xs text-[#907B67]">
                          {block.durationMinutes}m + {block.breakMinutesAfter}m break · {block.reason}
                        </p>
                      </div>
                      <span className="rounded-full bg-[#A8B9A0]/25 px-3 py-1 text-xs font-bold text-[#19392E]">
                        Priority {block.priorityScore}
                      </span>
                    </div>
                  ))}

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      onClick={() => setScheduleProposal(null)}
                      className="rounded-2xl border border-[#D6BFA5] px-4 py-2.5 text-xs font-bold text-[#594536]"
                    >
                      Discard Proposal
                    </button>
                    <button
                      onClick={() => applyScheduleMutation.mutate()}
                      disabled={applyScheduleMutation.isPending}
                      className="rounded-2xl bg-[#244B3C] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] cursor-pointer"
                    >
                      Approve & Apply Schedule
                    </button>
                  </div>
                </div>
              )}

              {scheduleProposal.unscheduled.length > 0 && (
                <div className="rounded-2xl bg-[#F3DEDC]/60 p-4 space-y-1.5 text-xs">
                  <p className="font-bold text-[#594536]">Deferred / Excluded from Today’s Blocks:</p>
                  {scheduleProposal.unscheduled.map((u) => (
                    <p key={u.taskId} className="text-[#594536]">
                      • <strong>{u.title}</strong> — {u.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : view === 'projects' ? (
        <div className="space-y-4">{projectGroups.length === 0 ? <div className="habiterra-panel p-10 text-center"><GitBranch className="mx-auto mb-3 h-8 w-8 text-[#A8B9A0]" /><h2 className="font-bold text-[#244B3C]">No project breakdowns yet</h2><p className="mt-1 text-sm text-[#907B67]">Open a large task and use Break Into Steps to create a project journey with linked subtasks.</p></div> : projectGroups.map(({ parent, children }) => { const doneCount = children.filter((t) => t.status === 'completed').length; return <section key={parent._id} className="habiterra-panel p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-widest text-[#907B67]">Project journey</p><h2 className="mt-1 text-lg font-bold text-[#244B3C]">{parent.title}</h2><p className="mt-1 text-xs text-[#907B67]">{doneCount} of {children.length} steps complete · parent {parent.status}</p></div><button onClick={() => openEditModal(parent)} className="rounded-xl border border-[#D6BFA5] px-3 py-2 text-xs font-bold text-[#244B3C]">Edit project</button></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-[#F7F1E8]"><div className="h-full rounded-full bg-[#6C9779]" style={{ width: `${Math.round(doneCount / Math.max(1, children.length) * 100)}%` }} /></div><div className="mt-4 space-y-2">{children.map((child, i) => <div key={child._id} className="flex items-center gap-3 rounded-xl bg-[#F7F1E8] px-3 py-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#244B3C]">{i + 1}</span><span className={`min-w-0 flex-1 text-sm font-semibold ${child.status === 'completed' ? 'text-[#907B67] line-through' : 'text-[#594536]'}`}>{child.title}</span>{child.blockedByTitle ? <span className="text-[10px] font-bold text-[#9b4444]">Blocked by {child.blockedByTitle}</span> : child.status === 'completed' ? <span className="text-[10px] font-bold text-[#244B3C]">Done</span> : <Link href={`/focus?taskId=${child._id}`} className="text-[10px] font-bold text-[#244B3C]">Focus</Link>}</div>)}</div></section>; })}</div>
      ) : tasks.length === 0 ? (
        <div className="habiterra-panel p-12 text-center space-y-3">
          <Sparkles className="mx-auto h-9 w-9 text-[#A8B9A0]" />
          <h3 className="text-lg font-bold text-[#244B3C]">No tasks match this view</h3>
          <p className="text-sm text-[#907B67]">
            Create a realistic study commitment to earn coins and energize your town.
          </p>
          <button
            onClick={openNewModal}
            className="mt-2 inline-flex items-center gap-2 rounded-2xl bg-[#244B3C] px-5 py-2.5 text-sm font-semibold text-[#FFFDF9] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create Task
          </button>
        </div>
      ) : view === 'calendar' ? (
        <section className="habiterra-panel space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button aria-label="Previous calendar period" onClick={() => setCalendarDate((current) => { const next = new Date(current); next.setDate(next.getDate() - (calendarMode === 'day' ? 1 : calendarMode === 'week' ? 7 : 30)); return next; })} className="rounded-xl border border-[#D6BFA5] px-3 py-2 text-sm font-bold text-[#244B3C]">‹</button>
              <h2 className="min-w-36 text-center text-sm font-bold text-[#244B3C]">
                {calendarMode === 'day'
                  ? calendarDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
                  : calendarMode === 'week'
                  ? `${calendarDays[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${calendarDays[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
                  : calendarDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </h2>
              <button aria-label="Next calendar period" onClick={() => setCalendarDate((current) => { const next = new Date(current); next.setDate(next.getDate() + (calendarMode === 'day' ? 1 : calendarMode === 'week' ? 7 : 30)); return next; })} className="rounded-xl border border-[#D6BFA5] px-3 py-2 text-sm font-bold text-[#244B3C]">›</button>
              <button onClick={() => setCalendarDate(new Date())} className="rounded-xl border border-[#D6BFA5] px-3 py-2 text-xs font-bold text-[#594536]">Today</button>
            </div>
            <div className="flex rounded-full bg-[#F7F1E8] p-1">
              {(['day', 'week', 'month'] as const).map((mode) => (
                <button key={mode} onClick={() => setCalendarMode(mode)} className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize ${calendarMode === mode ? 'bg-[#244B3C] text-white' : 'text-[#594536]'}`}>{mode}</button>
              ))}
            </div>
          </div>
          <p className="text-xs text-[#907B67]">Tasks show on their due date and scheduled time. Drag an open task to another day to reschedule it; locked blocks and commitments stay fixed.</p>
          <div className={`grid gap-2 ${calendarMode === 'day' ? 'grid-cols-1' : calendarMode === 'month' ? 'grid-cols-2 sm:grid-cols-7' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-7'}`}>
            {calendarDays.map((day) => {
              const key = dateOnlyLocal(day);
              const dayTasks = tasks.filter((task) =>
                (task.taskType === 'consistency' && dateOnlyLocal(new Date(task.createdAt)) <= key) ||
                dateOnlyLocal(new Date(task.dueDate)) === key ||
                Boolean(task.scheduledStart && dateOnlyLocal(new Date(task.scheduledStart)) === key)
              );
              const isToday = dateOnlyLocal(day) === dateOnlyLocal(new Date());
              return (
                <div
                  key={key}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const task = tasks.find((candidate) => candidate._id === event.dataTransfer.getData('text/task-id'));
                    if (task) moveCalendarTask(task, day);
                  }}
                  className={`min-h-28 rounded-2xl border p-2.5 ${isToday ? 'border-[#244B3C] bg-[#E8EFE5]/55' : 'border-[#D6BFA5]/55 bg-[#FFFDF9]'}`}
                >
                  <div className="mb-2 flex items-center justify-between gap-1">
                    <span className={`text-[11px] font-bold ${isToday ? 'text-[#244B3C]' : 'text-[#907B67]'}`}>
                      {calendarMode === 'month' ? day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) : day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                    </span>
                    <button onClick={() => { openNewModal(); setDueDate(key); }} aria-label={`Add task for ${key}`} className="rounded-lg px-1.5 text-sm font-bold text-[#244B3C] hover:bg-[#F7F1E8]">+</button>
                  </div>
                  <div className="space-y-1.5">
                    {dayTasks.map((task) => {
                      const scheduledHere = task.scheduledStart && dateOnlyLocal(new Date(task.scheduledStart)) === key;
                      const done = task.taskType === 'consistency'
                        ? Boolean(task.dailyCompletionHistory?.some((entry) => entry.dateKey === key))
                        : task.status === 'completed';
                      return (
                        <button
                          key={task._id}
                          draggable={task.status === 'pending' && task.taskType !== 'consistency' && !task.isCalendarCommitment && !task.isManuallyLocked}
                          onDragStart={(event) => event.dataTransfer.setData('text/task-id', task._id)}
                          onClick={() => task.taskType === 'consistency' ? router.push(`/focus?taskId=${encodeURIComponent(task._id)}`) : openEditModal(task)}
                          title={task.taskType === 'consistency' ? 'Start the required focus session' : task.isManuallyLocked ? 'Time block is locked' : 'Open task details; drag to reschedule'}
                          className={`block w-full rounded-xl border px-2 py-1.5 text-left text-[10px] ${task.blockedByTitle ? 'border-[#EBC8C8] bg-[#F3DEDC]/70' : task.isCalendarCommitment ? 'border-[#D6BFA5] bg-[#F7F1E8]' : done ? 'border-[#A8B9A0] bg-[#E8EFE5]' : 'border-[#D6BFA5]/50 bg-[#F7F1E8]/75'} ${task.status === 'pending' && !task.isCalendarCommitment && !task.isManuallyLocked ? 'cursor-grab active:cursor-grabbing' : ''}`}
                        >
                          <span className="block truncate font-bold text-[#244B3C]">{task.title}</span>
                          <span className="mt-0.5 block text-[#907B67]">
                            {task.taskType === 'consistency' ? `Daily focus${done ? ' · done' : ''}` : scheduledHere ? new Date(task.scheduledStart!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : task.isCalendarCommitment ? 'Calendar commitment' : 'Due'}
                            {task.isManuallyLocked && ' · locked'}
                            {task.blockedByTitle && ' · blocked'}
                          </span>
                        </button>
                      );
                    })}
                    {dayTasks.length === 0 && <p className="py-2 text-center text-[10px] text-[#A18A73]">Drop a task here</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => {
            const isConsistency = task.taskType === 'consistency';
            const done = isConsistency
              ? Boolean(task.completedToday)
              : task.status === 'completed';
            const todayFocusMin = task.todayFocusMinutes || 0;
            const reqFocusMin = task.requiredDailyFocusMinutes || 15;
            const todaySess = task.todaySessionsCount || 0;
            const reqSess = task.requiredDailySessions || 1;
            const progressPct = Math.min(100, Math.round((todayFocusMin / Math.max(1, reqFocusMin)) * 100));
            return (
              <div
                key={task._id}
                className={`habiterra-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  done ? 'opacity-80' : ''
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <button
                    disabled={(!task.isInbox && done) || completeMutation.isPending || Boolean(task.isCalendarCommitment)}
                    onClick={() => task.isInbox
                      ? updateMutation.mutate({ id: task._id, payload: { isInbox: false, dueDate: new Date().toISOString() } })
                      : isConsistency
                        ? router.push(`/focus?taskId=${encodeURIComponent(task._id)}`)
                        : completeMutation.mutate(task._id)}
                    className="mt-0.5 shrink-0 cursor-pointer disabled:cursor-default"
                    title={
                      isConsistency && !done
                        ? `Requires ${reqFocusMin}m across ${reqSess} focus session(s) today`
                        : undefined
                    }
                    aria-label={task.isInbox ? `Plan ${task.title}` : isConsistency && !done ? `Start focus session for ${task.title}` : `Mark ${task.title} complete`}
                  >
                    {task.isInbox ? <span className="rounded-lg bg-[#244B3C] px-2 py-1 text-[10px] font-bold text-white">Plan</span> : isConsistency && !done ? (
                      <TimerIcon className="h-6 w-6 text-[#244B3C] hover:text-[#19392E]" />
                    ) : done ? (
                      <CheckCircle2 className="h-6 w-6 text-[#244B3C]" />
                    ) : (
                      <Circle className="h-6 w-6 text-[#907B67] hover:text-[#244B3C]" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className={`font-bold text-base ${
                          done ? 'line-through text-[#907B67]' : 'text-[#244B3C]'
                        }`}
                      >
                        {task.title}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          isConsistency
                            ? 'bg-[#244B3C] text-[#FFFDF9]'
                            : 'bg-[#F7F1E8] border border-[#D6BFA5]/70 text-[#594536]'
                        }`}
                      >
                        {isConsistency && <Flame className="h-3 w-3" />}
                        {isConsistency
                          ? 'Daily Consistency — +10 Coins'
                          : task.isCalendarCommitment ? 'Calendar Commitment' : task.isInbox ? 'Inbox item' : 'Normal Task — +2 Coins'}
                      </span>
                      {!done && task.priorityScore !== undefined && (
                        <span className="rounded-full bg-[#A8B9A0]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#19392E]">
                          Score {task.priorityScore}
                        </span>
                      )}
                      {task.blockedByTitle && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F3DEDC] px-2.5 py-0.5 text-[10px] font-bold text-[#9b4444]">
                          <Lock className="h-3 w-3" />
                          Blocked by {task.blockedByTitle}
                        </span>
                      )}
                      {task.isRecurring && !isConsistency && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#A8B9A0]/25 px-2.5 py-0.5 text-[10px] font-bold text-[#19392E]">
                          <Repeat className="h-3 w-3" />
                          {task.recurrencePattern}
                        </span>
                      )}
                    </div>
                    {isConsistency && (
                      <div className="mt-2 max-w-md space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[#594536]">
                          <span>
                            Today&apos;s Daily Progress: {todayFocusMin}/{reqFocusMin}m · {todaySess}/{reqSess} session(s)
                          </span>
                          <span className={done ? 'text-[#244B3C] font-bold' : 'text-[#907B67]'}>
                            {done ? 'Qualified Today' : `${Math.max(0, reqFocusMin - todayFocusMin)}m left`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F7F1E8] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#244B3C] transition-all"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        {done && (
                          <p className="pt-1 text-[11px] font-semibold text-[#244B3C]">
                            Done for today. After 12:00 AM, you&apos;ll see this task again for tomorrow.
                          </p>
                        )}
                      </div>
                    )}
                    {!done && task.priorityReason && (
                      <p className="mt-1 text-[11px] font-medium text-[#244B3C]">
                        {task.priorityReason}
                      </p>
                    )}
                    {task.description && (
                      <p className="mt-0.5 text-xs text-[#907B67] line-clamp-2">
                        {task.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-[#F7F1E8] px-2.5 py-0.5 font-semibold text-[#244B3C]">
                        {task.category}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold capitalize ${
                          task.priority === 'high'
                            ? 'bg-[#F3DEDC] text-[#594536]'
                            : 'bg-[#F7F1E8] text-[#907B67]'
                        }`}
                      >
                        {task.priority}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#907B67]">
                        <Clock className="h-3.5 w-3.5" />
                        {task.estimatedMinutes}m est{(task.actualMinutes || 0) > 0 ? ` · ${task.actualMinutes}m focused` : ''}
                      </span>
                      <span className="text-[#907B67]">
                        Due {new Date(task.dueDate).toLocaleDateString()}
                      </span>
                      {task.scheduledStart && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#A8B9A0]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#19392E]">
                          Scheduled{' '}
                          {new Date(task.scheduledStart).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {task.scheduledEnd && !task.isCalendarCommitment && (
                            <button
                              type="button"
                              onClick={() => updateMutation.mutate({ id: task._id, payload: { isManuallyLocked: !task.isManuallyLocked } })}
                              title={task.isManuallyLocked ? 'Unlock this block for Smart Schedule' : 'Keep this block fixed in Smart Schedule'}
                              aria-label={`${task.isManuallyLocked ? 'Unlock' : 'Lock'} ${task.title} schedule`}
                              className="ml-1 rounded-full p-0.5 hover:bg-white/70"
                            >
                              {task.isManuallyLocked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-end sm:self-center shrink-0">
                  {!done && (
                    <>
                      <Link
                        href={`/focus?taskId=${task._id}`}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#244B3C] px-2.5 py-1.5 text-[11px] font-bold text-[#FFFDF9] hover:bg-[#19392E]"
                        title="Start a linked focus session for this task"
                      >
                        <TimerIcon className="h-3.5 w-3.5" />
                        Focus
                      </Link>
                      <button
                        onClick={() => decomposeMutation.mutate(task._id)}
                        disabled={decomposeMutation.isPending}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#A8B9A0] bg-[#A8B9A0]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#19392E] hover:bg-[#A8B9A0]/30 cursor-pointer"
                        title="Divide into subtasks with an editable Gemini proposal"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        {decomposeMutation.isPending ? 'Thinking…' : 'Divide into subtasks'}
                      </button>
                      <button
                        onClick={() => postponeMutation.mutate(task._id)}
                        className="rounded-xl border border-[#D6BFA5] px-2.5 py-1.5 text-[11px] font-semibold text-[#594536] hover:bg-[#F7F1E8] cursor-pointer"
                        title="Postpone due date by 1 day"
                      >
                        +1d
                      </button>
                    </>
                  )}
                  {done && (
                    <span className="rounded-full bg-[#A8B9A0]/30 px-3 py-1 text-xs font-bold text-[#19392E]">
                      {isConsistency ? '+10 Daily Coins' : task.coinsAwarded > 0 ? `+${task.coinsAwarded} coins` : 'Completed'}
                    </span>
                  )}
                  <button
                    onClick={() => openEditModal(task)}
                    className="rounded-xl border border-[#D6BFA5] p-2 text-[#594536] hover:bg-[#F7F1E8] cursor-pointer"
                    aria-label="Edit task"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setDeleteConfirmTask(task)}
                    className="rounded-xl border border-[#EBC8C8] p-2 text-[#9b4444] hover:bg-[#F3DEDC]/60 cursor-pointer"
                    aria-label="Delete task"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#19392E]/40 p-4 backdrop-blur-xs">
          <div className="habiterra-panel w-full max-w-lg p-6 sm:p-7 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-bold text-[#244B3C]">
                {editingTask ? 'Edit Task' : 'Create Productivity Task'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-full p-1.5 text-[#907B67] hover:bg-[#F7F1E8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-[#594536] mb-1.5">
                  Task Type &amp; Coin Reward
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTaskType('normal')}
                    className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                      taskType === 'normal'
                        ? 'border-[#244B3C] bg-[#A8B9A0]/20 ring-1 ring-[#244B3C]'
                        : 'border-[#D6BFA5] bg-[#FFFDF9]'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#244B3C]">Normal Task — +2 Coins</p>
                    <p className="mt-0.5 text-[11px] text-[#907B67]">
                      One-time reward when completed.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskType('consistency')}
                    className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                      taskType === 'consistency'
                        ? 'border-[#244B3C] bg-[#A8B9A0]/20 ring-1 ring-[#244B3C]'
                        : 'border-[#D6BFA5] bg-[#FFFDF9]'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#244B3C]">Daily Consistency — +10 Coins</p>
                    <p className="mt-0.5 text-[11px] text-[#907B67]">
                      Once/day via qualifying focus.
                    </p>
                  </button>
                </div>
              </div>

              {taskType === 'consistency' && (
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#F7F1E8] p-3.5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#594536] mb-1">
                      Daily Focus Required (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={480}
                      value={requiredDailyFocusMinutes}
                      onChange={(e) => setRequiredDailyFocusMinutes(Math.max(1, Number(e.target.value) || 15))}
                      className="w-full rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#594536] mb-1">
                      Required Sessions / Day
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={requiredDailySessions}
                      onChange={(e) => setRequiredDailySessions(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
                  Title
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Prepare for a Java full-stack interview"
                  className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Notes, chapters, or acceptance criteria..."
                  className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as TaskCategory)}
                    className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2.5 text-sm"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
                    Priority
                  </label>
                  <select
                    value={formPriority}
                    onChange={(e) => {
                      setFormPriority(e.target.value as TaskPriority);
                      setUserPriorityOverride(true);
                    }}
                    className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2.5 text-sm"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#594536] mb-1 inline-flex items-center gap-1">
                  <GitBranch className="h-3.5 w-3.5" />
                  Prerequisite Dependency (Optional)
                </label>
                <select
                  value={dependsOnTaskId}
                  onChange={(e) => setDependsOnTaskId(e.target.value)}
                  className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2.5 text-sm"
                >
                  <option value="">No dependency</option>
                  {pendingOptions.map((opt) => (
                    <option key={opt._id} value={opt._id}>
                      Requires: {opt.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
                    Est. Minutes
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={480}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                    className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#F7F1E8]/70 p-3.5">
                <p className="mb-2 text-xs font-bold uppercase text-[#594536]">Schedule a time block (optional)</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-[11px] font-semibold text-[#594536]">
                    Start
                    <input type="datetime-local" value={scheduledStartInput} onChange={(e) => setScheduledStartInput(e.target.value)} className="mt-1 block w-full rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2 text-xs" />
                  </label>
                  <label className="text-[11px] font-semibold text-[#594536]">
                    End
                    <input type="datetime-local" value={scheduledEndInput} onChange={(e) => setScheduledEndInput(e.target.value)} className="mt-1 block w-full rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-2 text-xs" />
                  </label>
                </div>
                <label className="mt-2 inline-flex items-center gap-2 text-[11px] font-semibold text-[#594536]">
                  <input type="checkbox" checked={lockSchedule} disabled={!scheduledStartInput || !scheduledEndInput} onChange={(e) => setLockSchedule(e.target.checked)} className="accent-[#244B3C]" />
                  Keep this time fixed when generating smart schedules
                </label>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold text-[#594536]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userPriorityOverride}
                    onChange={(e) => setUserPriorityOverride(e.target.checked)}
                    className="accent-[#244B3C]"
                  />
                  Override suggested priority
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="accent-[#244B3C]"
                  />
                  Recurring habit
                </label>

                {isRecurring && (
                  <select
                    value={recurrencePattern}
                    onChange={(e) =>
                      setRecurrencePattern(e.target.value as 'daily' | 'weekdays' | 'weekly')
                    }
                    className="rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-2.5 py-1 text-xs"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekly">Weekly</option>
                  </select>
                )}

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isProjectMilestone}
                    onChange={(e) => setIsProjectMilestone(e.target.checked)}
                    className="accent-[#244B3C]"
                  />
                  Project Milestone
                </label>
              </div>

              <div className="flex justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-2xl border border-[#D6BFA5] px-5 py-2.5 text-sm font-semibold text-[#594536]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-2xl bg-[#244B3C] px-6 py-2.5 text-sm font-semibold text-[#FFFDF9] hover:bg-[#19392E] cursor-pointer"
                >
                  {editingTask ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI Task Decomposition Review & Approval Modal */}
      {decomposeParent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#19392E]/40 p-4 backdrop-blur-xs">
          <div className="habiterra-panel w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <span className="rounded-full bg-[#A8B9A0]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#19392E]">
                  Review Subtasks ({decomposeParent.source})
                </span>
                <h3 className="mt-1 text-lg font-bold text-[#244B3C]">
                  Break Down: “{decomposeParent.title}”
                </h3>
              </div>
              <button
                onClick={() => setDecomposeParent(null)}
                className="rounded-full p-1.5 text-[#907B67] hover:bg-[#F7F1E8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {decomposeParent.source === 'deterministic' && (
              <p className="rounded-xl bg-[#F7F1E8] px-3 py-2 text-xs text-[#594536]">
                Gemini is unavailable right now, so these rule-based steps are a starting point. Edit them before adding.
              </p>
            )}
            <div className="space-y-2.5">
              {draftSubtasks.map((sub, idx) => (
                <div key={`${sub.sequence ?? idx}-${idx}`} className="rounded-2xl bg-[#F7F1E8] p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-extrabold text-[#244B3C]">{idx + 1}</span>
                    <input
                      value={sub.title}
                      aria-label={`Step ${idx + 1} title`}
                      onChange={(e) => setDraftSubtasks((prev) => prev.map((step, i) => i === idx ? { ...step, title: e.target.value } : step))}
                      className="min-w-0 flex-1 rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold"
                    />
                    <input
                      type="number"
                      min={5}
                      max={180}
                      aria-label={`Step ${idx + 1} minutes`}
                      value={sub.estimatedMinutes}
                      onChange={(e) => setDraftSubtasks((prev) => prev.map((step, i) => i === idx ? { ...step, estimatedMinutes: Number(e.target.value) || 20 } : step))}
                      className="w-16 rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-2 py-1.5 text-xs text-center"
                    />
                    <button type="button" disabled={idx === 0} onClick={() => moveBreakdownStep(idx, idx - 1)} className="rounded-lg p-1.5 text-[#244B3C] hover:bg-white disabled:opacity-35" title="Move step up"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" disabled={idx === draftSubtasks.length - 1} onClick={() => moveBreakdownStep(idx, idx + 1)} className="rounded-lg p-1.5 text-[#244B3C] hover:bg-white disabled:opacity-35" title="Move step down"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setDraftSubtasks((prev) => prev.filter((_, i) => i !== idx).map((step, i) => ({ ...step, sequence: i + 1, dependsOnIndex: step.dependsOnIndex === idx ? null : step.dependsOnIndex !== undefined && step.dependsOnIndex !== null && step.dependsOnIndex > idx ? step.dependsOnIndex - 1 : step.dependsOnIndex })))} className="rounded-lg p-1.5 text-[#9b4444] hover:bg-[#F3DEDC]" title="Remove subtask"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <input
                    value={sub.description || ''}
                    aria-label={`Step ${idx + 1} description`}
                    onChange={(e) => setDraftSubtasks((prev) => prev.map((step, i) => i === idx ? { ...step, description: e.target.value } : step))}
                    placeholder="What does this step involve?"
                    className="w-full rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-3 py-1.5 text-xs"
                  />
                  <div className="grid gap-2 sm:grid-cols-3">
                    <select aria-label={`Step ${idx + 1} category`} value={sub.category} onChange={(e) => setDraftSubtasks((prev) => prev.map((step, i) => i === idx ? { ...step, category: e.target.value as TaskCategory } : step))} className="rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-2 py-1.5 text-[11px]">
                      {CATEGORIES.filter((candidate) => candidate !== 'All').map((candidate) => <option key={candidate} value={candidate}>{candidate}</option>)}
                    </select>
                    <select aria-label={`Step ${idx + 1} priority`} value={sub.priority} onChange={(e) => setDraftSubtasks((prev) => prev.map((step, i) => i === idx ? { ...step, priority: e.target.value as TaskPriority } : step))} className="rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-2 py-1.5 text-[11px]">
                      <option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option>
                    </select>
                    <select aria-label={`Step ${idx + 1} dependency`} value={sub.dependsOnIndex ?? ''} onChange={(e) => setDraftSubtasks((prev) => prev.map((step, i) => i === idx ? { ...step, dependsOnIndex: e.target.value === '' ? null : Number(e.target.value) } : step))} className="rounded-xl border border-[#D6BFA5] bg-[#FFFDF9] px-2 py-1.5 text-[11px]">
                      <option value="">No prerequisite</option>
                      {draftSubtasks.slice(0, idx).map((earlierStep, earlierIndex) => <option key={earlierIndex} value={earlierIndex}>After step {earlierIndex + 1}: {earlierStep.title}</option>)}
                    </select>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" disabled={draftSubtasks.length >= 8} onClick={() => setDraftSubtasks((prev) => [...prev, { title: '', description: '', category: prev[0]?.category || 'Academics', estimatedMinutes: 20, priority: 'medium', sequence: prev.length + 1, dependsOnIndex: prev.length ? prev.length - 1 : null }])} className="rounded-xl border border-[#D6BFA5] px-3 py-2 text-xs font-bold text-[#244B3C] disabled:opacity-40">+ Add step</button>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => setDecomposeParent(null)}
                className="rounded-2xl border border-[#D6BFA5] px-4 py-2 text-xs font-semibold text-[#594536]"
              >
                Cancel
              </button>
              <button
                disabled={draftSubtasks.length === 0 || approveSubtasksMutation.isPending}
                onClick={() => approveSubtasksMutation.mutate()}
                className="rounded-2xl bg-[#244B3C] px-5 py-2 text-xs font-bold text-[#FFFDF9] cursor-pointer"
              >
                Approve & Add {draftSubtasks.length} Subtasks
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteConfirmTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#19392E]/40 p-4 backdrop-blur-xs">
          <div className="habiterra-panel w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#244B3C]">Delete Task?</h3>
            <p className="text-sm text-[#594536]">
              Remove <span className="font-semibold">“{deleteConfirmTask.title}”</span> from your planner?
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setDeleteConfirmTask(null)}
                className="rounded-2xl border border-[#D6BFA5] px-4 py-2 text-xs font-semibold text-[#594536]"
              >
                Keep Task
              </button>
              <button
                onClick={() => deleteMutation.mutate(deleteConfirmTask._id)}
                className="rounded-2xl bg-[#9b4444] px-4 py-2 text-xs font-semibold text-[#FFFDF9] cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
