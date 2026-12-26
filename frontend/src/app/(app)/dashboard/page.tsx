'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Coins,
  Flame,
  HeartHandshake,
  Loader2,
  Sparkles,
  Store,
  Timer,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth, useToast } from '@/components/providers/AppProviders';
import { CircularProgressRing, StatusPill } from '@/components/ui/UiElements';
import { CozyWorldCanvas } from '@/components/world/CozyWorldCanvas';
import { analyticsApi, consistencyApi, extractApiError, onboardingApi, tasksApi } from '@/lib/api';

function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function DashboardPage() {
  const { user, refreshUser } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [availableMinutes, setAvailableMinutes] = useState(25);

  const nextTaskQuery = useQuery({
    queryKey: ['next-task-suggestion'],
    queryFn: () => tasksApi.list({ status: 'pending', sort: 'smart' }),
  });
  const checkinQuery = useQuery({ queryKey: ['consistency'], queryFn: consistencyApi.get });

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: analyticsApi.getDashboard,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: analyticsApi.getOverview,
  });

  const weeklyQuery = useQuery({
    queryKey: ['analytics-weekly'],
    queryFn: analyticsApi.getWeekly,
  });

  const categoriesQuery = useQuery({
    queryKey: ['analytics-categories'],
    queryFn: analyticsApi.getCategories,
  });

  const intelligenceQuery = useQuery({
    queryKey: ['analytics-intelligence'],
    queryFn: analyticsApi.getIntelligence,
  });
  const missionsQuery = useQuery({ queryKey: ['daily-missions'], queryFn: analyticsApi.getDailyMissions });

  const completeTaskMutation = useMutation({
    mutationFn: (taskId: string) => tasksApi.complete(taskId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['next-task-suggestion'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-weekly'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-categories'] });
      queryClient.invalidateQueries({ queryKey: ['daily-missions'] });
      if (!res.alreadyCompleted && res.coinsAwarded > 0) {
        pushToast(`Task completed! Earned +${res.coinsAwarded} HABITERRA Coins.`);
      }
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const dismissTutorialMutation = useMutation({
    mutationFn: () => onboardingApi.save({ tutorialCompleted: true }),
    onSuccess: () => {
      void refreshUser();
      pushToast('Interactive guide marked complete!', 'info');
    },
  });

  if (dashboardQuery.isLoading) {
    return (
      <div className="flex h-72 items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#244B3C]" />
      </div>
    );
  }

  const data = dashboardQuery.data;
  if (!data) return null;

  const overview = overviewQuery.data;
  const weekly = weeklyQuery.data?.weekly || [];
  const heatmap = weeklyQuery.data?.heatmap || [];
  const categories = (categoriesQuery.data || [])
    .filter((c) => c.totalTasks > 0 || c.focusMinutes > 0)
    .sort((a, b) => b.focusMinutes + b.totalTasks * 10 - (a.focusMinutes + a.totalTasks * 10));
  const maxCategoryWeight = Math.max(
    1,
    ...categories.map((c) => c.focusMinutes + c.totalTasks * 10)
  );
  const intel = intelligenceQuery.data;
  const helpfulInsights = (intel?.insights || []).filter((i) => i.sufficientData).slice(0, 3);

  const firstName = user?.fullName.split(' ')[0] || 'Scholar';
  const availableTasks = [...(nextTaskQuery.data || [])]
    .filter((task) => !task.isInbox && !task.isCalendarCommitment && !task.blockedByTitle);
  const energyLevel = checkinQuery.data?.todayCheckIn?.energyLevel;
  const fittingTasks = availableTasks.filter((task) => task.estimatedMinutes <= availableMinutes);
  const nextTask = [...(fittingTasks.length ? fittingTasks : availableTasks)]
    .sort((a, b) => {
      const shortTaskPreference = (task: typeof a) => energyLevel !== undefined && energyLevel <= 2 && task.estimatedMinutes <= 30 ? 12 : 0;
      return ((b.priorityScore || 0) + shortTaskPreference(b)) - ((a.priorityScore || 0) + shortTaskPreference(a));
    })[0];

  return (
    <div className="space-y-6">
      {/* Recovery Banner if active */}
      {data.consistency.recoveryModeActive && (
        <div className="rounded-[24px] border border-[#EBC8C8] bg-[#F3DEDC]/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFFDF9] text-[#244B3C]">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-bold text-[#244B3C]">
                Your world has slowed down. Let’s bring it back to life.
              </h2>
              <p className="text-sm text-[#594536]">
                {data.consistency.recoveryMissionsCount} gentle recovery missions are ready — no pressure, just one small step.
              </p>
            </div>
          </div>
          <Link
            href="/consistency"
            className="inline-flex items-center gap-2 rounded-2xl bg-[#244B3C] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] shrink-0"
          >
            Start Recovery
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Interactive Tutorial Card if not yet completed */}
      {user && !user.tutorialCompleted && (
        <div className="habiterra-card p-5 bg-[#FFFDF9] border-[#A8B9A0]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#244B3C]" />
              <h2 className="font-bold text-sm text-[#244B3C]">
                Starter Guide — Grow Your First Asset
              </h2>
            </div>
            <button
              onClick={() => dismissTutorialMutation.mutate()}
              className="text-xs font-semibold text-[#907B67] hover:text-[#244B3C] cursor-pointer"
            >
              Mark Complete / Dismiss
            </button>
          </div>
          <div className="grid sm:grid-cols-4 gap-2.5 text-xs">
            {[
              { label: '1. Create & finish a task', href: '/tasks' },
              { label: '2. Complete a focus sprint', href: '/focus' },
              { label: '3. Buy a tree in Marketplace', href: '/marketplace' },
              { label: '4. Place it in My World', href: '/world' },
            ].map((step) => (
              <Link
                key={step.href}
                href={step.href}
                className="rounded-xl bg-[#F7F1E8] px-3.5 py-2.5 font-semibold text-[#594536] hover:bg-[#A8B9A0]/25 transition flex items-center justify-between"
              >
                <span>{step.label}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#244B3C]" />
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Personalized Greeting + Top Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold text-[#244B3C]">
            {getGreeting()}, {firstName}.
          </h2>
          <p className="mt-0.5 text-sm text-[#907B67]">
            Here’s your simple snapshot for today and how your habits are growing your town.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/focus"
            className="inline-flex items-center gap-2 rounded-2xl bg-[#244B3C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#FFFDF9] hover:bg-[#19392E]"
          >
            <Timer className="h-4 w-4" />
            Start Focus Session
          </Link>
          <Link
            href="/tasks"
            className="inline-flex items-center gap-2 rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#594536] hover:bg-[#F7F1E8]"
          >
            Manage Tasks
          </Link>
        </div>
      </div>

      <section className="habiterra-panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#907B67]">What should I do now?</p><label className="text-[11px] font-semibold text-[#907B67]">I have <select value={availableMinutes} onChange={(e) => setAvailableMinutes(Number(e.target.value))} className="rounded-lg border border-[#D6BFA5] bg-white px-2 py-1 text-[#244B3C]">{[15,25,45,60,90,120].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label></div>{nextTask ? <><h2 className="mt-1 text-lg font-bold text-[#244B3C]">{nextTask.title}</h2><p className="mt-1 text-xs text-[#907B67]">{nextTask.priorityReason || `${nextTask.category} · ${nextTask.estimatedMinutes} min`} · {nextTask.estimatedMinutes} min {nextTask.estimatedMinutes > availableMinutes ? ' (longer than your available window)' : 'fits your available window'}{energyLevel !== undefined ? ` · energy ${energyLevel}/5` : ''}{nextTask.dueDate ? ` · Due ${new Date(nextTask.dueDate).toLocaleDateString()}` : ''}</p></> : <p className="mt-1 text-sm text-[#907B67]">No unblocked tasks are waiting. Capture something new or take a break.</p>}</div>
        {nextTask && <div className="flex shrink-0 gap-2"><Link href={`/focus?taskId=${nextTask._id}`} className="inline-flex items-center gap-2 rounded-xl bg-[#244B3C] px-4 py-2.5 text-xs font-bold text-white"><Timer className="h-4 w-4" />Focus on this</Link><Link href={`/tasks?task=${nextTask._id}`} className="rounded-xl border border-[#D6BFA5] bg-white px-4 py-2.5 text-xs font-bold text-[#244B3C]">Open task</Link></div>}
      </section>

      {intel?.workload && (
        <Link href="/consistency" className="habiterra-card flex flex-wrap items-center justify-between gap-3 p-4 transition hover:border-[#A8B9A0]">
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#907B67]">Weekly workload</p><p className="mt-0.5 text-sm font-extrabold text-[#244B3C]">{intel.workload.band} · {intel.workload.score}/100</p><p className="mt-0.5 text-xs text-[#907B67]">{(intel.workload.plannedMinutes / 60).toFixed(1)}h planned of {(intel.workload.availableMinutes / 60).toFixed(1)}h available · {intel.workload.deadlineCount} deadlines this week</p></div>
          <span className="text-xs font-bold text-[#244B3C]">See why & plan gently →</span>
        </Link>
      )}

      {missionsQuery.data && (
        <section className="habiterra-panel p-5" aria-label="Daily missions">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div><h2 className="text-base font-bold text-[#244B3C]">Small wins for your island</h2><p className="text-xs text-[#907B67]">Optional daily missions. Rest days never remove progress or rewards.</p></div>
            <span className="rounded-full bg-[#A8B9A0]/25 px-3 py-1 text-xs font-bold text-[#244B3C]">Knowledge Garden · {missionsQuery.data.knowledgeGarden.points} points</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {missionsQuery.data.missions.map((mission) => (
              <div key={mission.key} className="rounded-2xl border border-[#E7D4BF] bg-[#FFFDF9] p-3">
                <div className="flex justify-between gap-2"><p className="text-sm font-bold text-[#244B3C]">{mission.title}</p><span className="shrink-0 text-xs font-bold text-[#907B67]">+{mission.rewardCoins} coins</span></div>
                <p className="mt-1 text-xs text-[#907B67]">{mission.description}</p>
                <p className="mt-2 text-xs font-semibold text-[#594536]">{mission.completed ? 'Complete · reward secured' : `${mission.progress}/${mission.target} progress`}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Top 4 Clear Overview & Analytics KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Today's Progress */}
        <div className="habiterra-card p-5 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#907B67]">
              Today’s Tasks
            </p>
            <p className="text-2xl font-extrabold text-[#244B3C]">
              {data.todayProgress.completed} / {data.todayProgress.total || 0}
            </p>
            <p className="text-xs text-[#594536]">
              {data.todayProgress.remaining} left today
            </p>
          </div>
          <CircularProgressRing
            percentage={data.todayProgress.percentage}
            size={74}
            strokeWidth={7}
            sublabel="Done"
          />
        </div>

        {/* Coin Wallet */}
        <div className="habiterra-card p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#907B67]">
                Coin Wallet
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#244B3C]">
                {data.wallet.balance.toLocaleString()}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F3DEDC] text-[#244B3C]">
              <Coins className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="rounded-full bg-[#A8B9A0]/25 px-2.5 py-0.5 font-bold text-[#19392E]">
              +{data.wallet.earnedToday} today
            </span>
            <Link href="/marketplace" className="inline-flex items-center gap-1 font-bold text-[#244B3C] hover:underline">
              <Store className="h-3.5 w-3.5" />
              Shop
            </Link>
          </div>
        </div>

        {/* Consistency Streak */}
        <div className="habiterra-card p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#907B67]">
                Consistency
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#244B3C]">
                {data.consistency.streakDays}d Streak
              </p>
            </div>
            <StatusPill health={data.consistency.islandHealth} />
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-[#594536]">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Flame className="h-3.5 w-3.5 text-[#244B3C]" />
              {data.consistency.score}% score
            </span>
            <Link href="/consistency" className="font-bold text-[#244B3C] hover:underline">
              Details
            </Link>
          </div>
        </div>

        {/* Total Focus & Completion Summary */}
        <div className="habiterra-card p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#907B67]">
                Focus Logged
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#244B3C]">
                {overview?.totalFocusHours ?? 0} hrs
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F7F1E8] text-[#244B3C]">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-[#594536]">
            <span>{overview?.focusSessionCount ?? 0} focus sessions</span>
            <span className="font-bold text-[#244B3C]">
              {overview?.completionRate ?? 0}% tasks done
            </span>
          </div>
        </div>
      </div>

      {/* Main Split: Today's Commitments + Virtual World Preview */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Today's Commitments */}
        <div className="lg:col-span-5 habiterra-panel p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#244B3C]">Today’s Commitments</h3>
              <Link href="/tasks" className="text-xs font-bold text-[#244B3C] hover:underline">
                View all
              </Link>
            </div>

            {data.commitments.length === 0 ? (
              <div className="rounded-2xl bg-[#F7F1E8] p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[#594536]">No commitments scheduled yet.</p>
                <p className="text-xs text-[#907B67]">Create a study task to start earning coins.</p>
                <Link
                  href="/tasks"
                  className="inline-block mt-2 rounded-xl bg-[#244B3C] px-4 py-2 text-xs font-semibold text-[#FFFDF9]"
                >
                  Add First Task
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.commitments.slice(0, 5).map((task) => {
                  const isConsistency = task.taskType === 'consistency';
                  const done = isConsistency
                    ? Boolean(task.completedToday)
                    : task.status === 'completed';
                  return (
                    <div
                      key={task._id}
                      className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 transition ${
                        done
                          ? 'border-[#A8B9A0]/50 bg-[#A8B9A0]/15 opacity-75'
                          : 'border-[#D6BFA5]/50 bg-[#F7F1E8]/60'
                      }`}
                    >
                      <button
                        disabled={done || completeTaskMutation.isPending}
                        onClick={() => completeTaskMutation.mutate(task._id)}
                        className="text-[#244B3C] shrink-0 cursor-pointer disabled:cursor-default"
                        aria-label={`Complete ${task.title}`}
                      >
                        {done ? (
                          <CheckCircle2 className="h-5 w-5 text-[#244B3C]" />
                        ) : (
                          <Circle className="h-5 w-5 text-[#907B67] hover:text-[#244B3C]" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-sm font-semibold ${
                            done ? 'line-through text-[#907B67]' : 'text-[#594536]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#907B67]">
                          <span className="rounded-full bg-[#FFFDF9] px-2 py-0.5 font-semibold text-[#244B3C]">
                            {isConsistency ? '+10 Daily' : '+2 Coins'}
                          </span>
                          <span>{task.category}</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="h-3 w-3" />
                            {task.estimatedMinutes}m
                          </span>
                        </div>
                      </div>
                      {!done && (
                        <Link
                          href={`/focus?taskId=${task._id}`}
                          className="shrink-0 rounded-xl bg-[#244B3C] px-2.5 py-1 text-[11px] font-bold text-[#FFFDF9]"
                        >
                          Focus
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-[#D6BFA5]/40">
            <p className="text-xs font-bold uppercase tracking-wider text-[#907B67] mb-2">
              Recent Coin Activity
            </p>
            <div className="space-y-1.5">
              {data.wallet.recentTransactions.slice(0, 3).map((tx) => (
                <div key={tx._id} className="flex items-center justify-between text-xs">
                  <span className="truncate text-[#594536] max-w-[72%]">{tx.description}</span>
                  <span
                    className={`font-bold ${
                      tx.type === 'spend' ? 'text-[#907B67]' : 'text-[#244B3C]'
                    }`}
                  >
                    {tx.type === 'spend' ? '-' : '+'}
                    {tx.amount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Virtual World Preview */}
        <div className="lg:col-span-7 habiterra-panel p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="text-lg font-bold text-[#244B3C]">{data.world.name}</h3>
              <p className="text-xs text-[#907B67]">
                {data.worldObjects.length} structures &amp; trees · Happiness{' '}
                {data.world.cityMetrics?.happinessScore ?? 55}/100 · Level {data.world.expansionLevel}
              </p>
            </div>
            <Link
              href="/world"
              className="inline-flex items-center gap-2 rounded-2xl bg-[#244B3C] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#19392E]"
            >
              Visit My City
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <CozyWorldCanvas world={data.world} objects={data.worldObjects} zoom={0.98} />
          {data.world.cityMetrics?.recommendations?.[0] && (
            <p className="mt-3 rounded-2xl bg-[#F7F1E8] px-3.5 py-2 text-xs text-[#594536]">
              <strong>City Tip:</strong> {data.world.cityMetrics.recommendations[0]}
            </p>
          )}
        </div>
      </div>

      {/* Unified Simple Analytics & Study Progress */}
      <div id="progress-analytics" className="habiterra-panel p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#244B3C]">
              Your Study Analytics — Simple View
            </h3>
            <p className="text-xs text-[#907B67]">
              Clear overview of your weekly focus minutes, active days, and top subjects.
            </p>
          </div>
          {intel?.studyPatterns.productiveHours.sufficientData && intel.studyPatterns.productiveHours.bestSlot && (
            <span className="rounded-full bg-[#A8B9A0]/25 px-3.5 py-1.5 text-xs font-bold text-[#19392E]">
              Observed active window: {intel.studyPatterns.productiveHours.bestSlot.label}
            </span>
          )}
        </div>

        {/* Plain-English Summary Strip */}
        {intel?.narrativeSummary && (
          <div className="rounded-2xl bg-[#F7F1E8] border border-[#D6BFA5]/50 p-4 text-xs text-[#594536] flex items-start gap-3">
            <BookOpen className="h-4 w-4 text-[#244B3C] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-[#244B3C]">Weekly Takeaway</p>
              <p className="leading-relaxed">{intel.narrativeSummary}</p>
            </div>
          </div>
        )}

        {/* Weekly Chart + 28-Day Consistency Heatmap */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-2xl border border-[#D6BFA5]/50 bg-[#FFFDF9] p-5">
            <div className="mb-3">
              <h4 className="text-sm font-bold text-[#244B3C]">Last 7 Days: Focus &amp; Tasks</h4>
              <p className="text-xs text-[#907B67]">
                Dark green bars show study minutes; sage bars show tasks finished.
              </p>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekly}>
                  <XAxis dataKey="label" stroke="#907B67" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#907B67" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFDF9',
                      borderColor: '#D6BFA5',
                      borderRadius: '16px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="focusMinutes" name="Focus Minutes" fill="#244B3C" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="tasksCompleted" name="Tasks Done" fill="#A8B9A0" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#D6BFA5]/50 bg-[#FFFDF9] p-5 space-y-3">
            <div>
              <h4 className="text-sm font-bold text-[#244B3C]">28-Day Active Rhythm</h4>
              <p className="text-xs text-[#907B67]">
                Darker green days mean more tasks or deeper focus completed.
              </p>
            </div>
            <div className="grid grid-cols-7 gap-2">
              {heatmap.map((cell) => {
                const intensity =
                  cell.count >= 3 || cell.focusMinutes >= 45
                    ? 'bg-[#244B3C] text-[#FFFDF9]'
                    : cell.count >= 1 || cell.focusMinutes >= 15
                    ? 'bg-[#A8B9A0] text-[#19392E]'
                    : 'bg-[#F7F1E8] text-[#907B67]';
                return (
                  <div
                    key={cell.dateKey}
                    title={`${cell.dateKey}: ${cell.count} activities, ${cell.focusMinutes}m focus`}
                    className={`aspect-square rounded-xl flex items-center justify-center text-[10px] font-bold ${intensity}`}
                  >
                    {cell.dateKey.slice(-2)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {intel?.studyPatterns && (
          <div className="space-y-3">
            <div><h4 className="text-sm font-bold text-[#244B3C]">Study Pattern Intelligence</h4><p className="text-xs text-[#907B67]">These patterns summarize recorded activity; time-of-day observations appear after five task or focus observations.</p></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-[#D6BFA5]/50 bg-[#FFFDF9] p-4"><p className="text-[10px] font-bold uppercase text-[#907B67]">Typical focus</p><p className="mt-1 text-lg font-extrabold text-[#244B3C]">{intel.studyPatterns.focus.averageMinutes}m avg · {intel.studyPatterns.focus.medianMinutes}m median</p><p className="text-[11px] text-[#907B67]">{intel.studyPatterns.focus.completedSessions} completed · {intel.studyPatterns.focus.interruptedSessions} interrupted</p></div>
              <div className="rounded-2xl border border-[#D6BFA5]/50 bg-[#FFFDF9] p-4"><p className="text-[10px] font-bold uppercase text-[#907B67]">Time of day</p>{intel.studyPatterns.productiveHours.bestSlot ? <><p className="mt-1 text-lg font-extrabold text-[#244B3C]">{intel.studyPatterns.productiveHours.bestSlot.label}</p><p className="text-[11px] text-[#907B67]">{intel.studyPatterns.productiveHours.observationCount} recorded observations</p></> : <p className="mt-1 text-xs text-[#907B67]">Not enough activity yet ({intel.studyPatterns.productiveHours.observationCount}/5 observations).</p>}</div>
              <div className="rounded-2xl border border-[#D6BFA5]/50 bg-[#FFFDF9] p-4"><p className="text-[10px] font-bold uppercase text-[#907B67]">Time estimates</p>{intel.studyPatterns.estimationAccuracy.sampleCount >= 4 && intel.studyPatterns.estimationAccuracy.averageDifferencePercent !== null ? <><p className="mt-1 text-lg font-extrabold text-[#244B3C]">{intel.studyPatterns.estimationAccuracy.averageDifferencePercent > 0 ? '+' : ''}{intel.studyPatterns.estimationAccuracy.averageDifferencePercent}%</p><p className="text-[11px] text-[#907B67]">Average actual time difference · {intel.studyPatterns.estimationAccuracy.sampleCount} tasks</p></> : <p className="mt-1 text-xs text-[#907B67]">Need 4 timed completions ({intel.studyPatterns.estimationAccuracy.sampleCount}/4).</p>}</div>
              <div className="rounded-2xl border border-[#D6BFA5]/50 bg-[#FFFDF9] p-4"><p className="text-[10px] font-bold uppercase text-[#907B67]">Weekly learning</p><p className="mt-1 text-lg font-extrabold text-[#244B3C]">{intel.studyPatterns.weekly.activeStudyDays}/7 active days</p><p className="text-[11px] text-[#907B67]">{intel.studyPatterns.weekly.completedTasks} tasks · {intel.studyPatterns.weekly.learningReviews} reviews · {intel.studyPatterns.weekly.quizzesTaken} quizzes</p></div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl bg-[#F7F1E8] p-4"><p className="text-xs font-bold text-[#244B3C]">Focus by category</p>{intel.studyPatterns.focus.byCategory.length ? <div className="mt-2 space-y-1.5">{intel.studyPatterns.focus.byCategory.slice(0, 4).map((item) => <p key={item.category} className="flex justify-between gap-3 text-xs text-[#594536]"><span>{item.category}</span><strong>{item.focusMinutes}m · {item.completedSessions} sessions</strong></p>)}</div> : <p className="mt-1 text-xs text-[#907B67]">Complete a focus session to build this view.</p>}</div>
              <div className="rounded-2xl bg-[#F7F1E8] p-4"><p className="text-xs font-bold text-[#244B3C]">Supportive suggestions</p><ul className="mt-2 space-y-1.5">{intel.studyPatterns.recommendations.map((recommendation) => <li key={recommendation} className="text-xs text-[#594536]">• {recommendation}</li>)}</ul>{intel.studyPatterns.procrastination.mostPostponedCategory && <p className="mt-2 text-[11px] text-[#907B67]">Most postponed category: {intel.studyPatterns.procrastination.mostPostponedCategory.category}</p>}</div>
            </div>
          </div>
        )}

        {/* Simple Subject Breakdown */}
        <div className="rounded-2xl border border-[#D6BFA5]/50 bg-[#FFFDF9] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-[#244B3C]">Where Your Effort Goes</h4>
              <p className="text-xs text-[#907B67]">
                Breakdown across your subjects and categories.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowMoreDetails((s) => !s)}
              className="inline-flex items-center gap-1 rounded-full bg-[#F7F1E8] px-3 py-1.5 text-xs font-bold text-[#244B3C] hover:bg-[#D6BFA5]/40 cursor-pointer"
            >
              {showMoreDetails ? 'Hide Detailed Tips & Badges' : 'View Study Tips & Badges'}
              {showMoreDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {categories.length === 0 ? (
            <p className="text-xs text-[#907B67]">
              Complete tasks or focus sessions to see your subject breakdown here.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => {
                const weight = cat.focusMinutes + cat.totalTasks * 10;
                const pct = Math.max(10, Math.round((weight / maxCategoryWeight) * 100));
                return (
                  <div key={cat.category} className="rounded-2xl bg-[#F7F1E8]/80 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-[#244B3C]">
                      <span>{cat.category}</span>
                      <span>
                        {cat.completedTasks}/{cat.totalTasks} tasks · {cat.focusMinutes}m
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#FFFDF9] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#244B3C]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Collapsible Clear Insights & Achievements */}
        {showMoreDetails && (
          <div className="space-y-4 pt-1">
            {helpfulInsights.length > 0 && (
              <div className="grid gap-3 md:grid-cols-3">
                {helpfulInsights.map((ins) => (
                  <div
                    key={ins.id}
                    className="rounded-2xl border border-[#D6BFA5]/60 bg-[#F7F1E8]/70 p-4 space-y-1.5"
                  >
                    <p className="text-xs font-bold text-[#244B3C]">{ins.title}</p>
                    <p className="text-xs text-[#594536]">{ins.detectedPattern}</p>
                    <p className="text-[11px] font-semibold text-[#19392E]">
                      Tip: {ins.recommendedAction}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {(overview?.achievements?.length || 0) > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase text-[#907B67]">
                  Unlocked Badges ({overview?.achievements.length})
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {overview?.achievements.map((ach) => (
                    <div
                      key={ach._id}
                      className="rounded-2xl bg-[#F3DEDC]/60 border border-[#EBC8C8] p-3.5 flex items-start gap-2.5"
                    >
                      <Award className="h-4 w-4 text-[#244B3C] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-xs text-[#244B3C]">{ach.title}</p>
                        <p className="text-[11px] text-[#594536] mt-0.5">{ach.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
