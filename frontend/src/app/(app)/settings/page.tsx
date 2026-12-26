'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CalendarDays, KeyRound, Loader2, LogOut, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useAuth, useToast } from '@/components/providers/AppProviders';
import { ProfileAvatarPicker } from '@/components/ui/ProfileAvatarPicker';
import { calendarApi, extractApiError, onboardingApi, usersApi } from '@/lib/api';
import { resolveAvatarUrl } from '@/lib/profileAvatars';
import type { UserProfile } from '@/types/habiterra';

export default function SettingsPage() {
  const { user } = useAuth();
  if (!user) return null;
  return <SettingsForm key={user.id} user={user} />;
}

function SettingsForm({ user }: { user: UserProfile }) {
  const router = useRouter();
  const { setUser, logout } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [pushEnabled, setPushEnabled] = useState(false);
  const calendarStatus = useQuery({ queryKey: ['google-calendar-status'], queryFn: calendarApi.googleStatus });

  useEffect(() => {
    let active = true;
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      navigator.serviceWorker.getRegistration('/sw.js').then((registration) => registration?.pushManager.getSubscription()).then((subscription) => { if (active) setPushEnabled(Boolean(subscription)); }).catch(() => undefined);
    }
    return () => { active = false; };
  }, []);

  const connectGoogleMutation = useMutation({
    mutationFn: calendarApi.beginGoogleConnect,
    onSuccess: (result) => window.location.assign(result.authorizationUrl),
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });
  const syncGoogleMutation = useMutation({
    mutationFn: calendarApi.syncGoogle,
    onSuccess: (result) => { queryClient.invalidateQueries({ queryKey: ['tasks'] }); queryClient.invalidateQueries({ queryKey: ['life-tasks'] }); queryClient.invalidateQueries({ queryKey: ['dashboard'] }); queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] }); pushToast(result.message); },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });
  const disconnectGoogleMutation = useMutation({
    mutationFn: calendarApi.disconnectGoogle,
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] }); queryClient.invalidateQueries({ queryKey: ['tasks'] }); queryClient.invalidateQueries({ queryKey: ['life-tasks'] }); pushToast('Google Calendar disconnected.', 'info'); },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const enablePush = async () => {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) throw new Error('This browser does not support Web Push.');
      const config = await calendarApi.pushConfig();
      if (!config.configured || !config.publicKey) throw new Error('Server push is not configured yet. Add the VAPID environment keys first.');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow notifications in your browser to enable scheduled reminders.');
      const registration = await navigator.serviceWorker.register('/sw.js');
      const key = config.publicKey.replace(/-/g, '+').replace(/_/g, '/');
      const paddedKey = key + '='.repeat((4 - key.length % 4) % 4);
      const applicationServerKey = Uint8Array.from(atob(paddedKey), (character) => character.charCodeAt(0));
      const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      await calendarApi.subscribePush(subscription.toJSON());
      setPushEnabled(true);
      pushToast('Server reminders enabled. They can arrive even when HABITERRA is closed.');
    } catch (err) { pushToast(extractApiError(err, err instanceof Error ? err.message : 'Could not enable reminders.'), 'error'); }
  };

  const disablePush = async () => {
    try {
      const registration = await navigator.serviceWorker.getRegistration('/sw.js');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) { await calendarApi.unsubscribePush(subscription.endpoint); await subscription.unsubscribe(); }
      setPushEnabled(false);
      pushToast('Server reminders disabled.', 'info');
    } catch (err) { pushToast(extractApiError(err), 'error'); }
  };

  const [fullName, setFullName] = useState(user.fullName || '');
  const [avatarUrl, setAvatarUrl] = useState<string>(resolveAvatarUrl(user.avatarUrl));
  const [college, setCollege] = useState(user.college || '');
  const [course, setCourse] = useState(user.course || '');
  const [academicYear, setAcademicYear] = useState(user.academicYear || '');
  const [dailyHours] = useState(user.availability?.dailyHours || 3);
  const [preferredTiming, setPreferredTiming] = useState<
    'morning' | 'afternoon' | 'evening' | 'night' | 'flexible'
  >(user.availability?.preferredTiming || 'evening');
  const [focusLength, setFocusLength] = useState(user.availability?.focusLength || 25);
  const [themePreference] = useState<'warm-cream' | 'sage-mist'>(
    user.themePreference || 'warm-cream'
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const profileMutation = useMutation({
    mutationFn: () =>
      usersApi.updateProfile({
        fullName,
        avatarUrl,
        college,
        course,
        academicYear,
        availability: { dailyHours, preferredTiming, focusLength },
        themePreference,
      }),
    onSuccess: (res) => {
      setUser(res.user);
      pushToast('Profile & preferences saved!');
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      usersApi.changePassword({ currentPassword, newPassword, confirmPassword }),
    onSuccess: (res) => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushToast(res.message);
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  const replayTutorialMutation = useMutation({
    mutationFn: () => onboardingApi.save({ tutorialCompleted: false }),
    onSuccess: (res) => {
      setUser(res.user);
      pushToast('Starter guide restored to your dashboard!', 'info');
      router.push('/dashboard');
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: () => usersApi.deleteAccount(deleteConfirmText),
    onSuccess: async () => {
      await logout();
      pushToast('Account deleted permanently.', 'info');
      router.push('/');
    },
    onError: (err) => pushToast(extractApiError(err), 'error'),
  });

  return (
    <div className="max-w-4xl space-y-6">
      {/* Profile & Academic Info */}
      <div className="habiterra-panel p-6 sm:p-8 space-y-5">
        <h2 className="text-xl font-bold text-[#244B3C]">Profile & Study Preferences</h2>
        <ProfileAvatarPicker
          value={avatarUrl}
          onChange={setAvatarUrl}
          label="Profile Avatar"
        />
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
              Full Name
            </label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
              College / University
            </label>
            <input
              value={college}
              onChange={(e) => setCollege(e.target.value)}
              className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
              Course / Major
            </label>
            <input
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
              Academic Year
            </label>
            <input
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
              Preferred Study Timing
            </label>
            <select
              value={preferredTiming}
              onChange={(e) =>
                setPreferredTiming(
                  e.target.value as 'morning' | 'afternoon' | 'evening' | 'night' | 'flexible'
                )
              }
              className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
            >
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="evening">Evening</option>
              <option value="night">Night</option>
              <option value="flexible">Flexible</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#594536] mb-1">
              Default Focus Length (min)
            </label>
            <input
              type="number"
              min={10}
              max={90}
              value={focusLength}
              onChange={(e) => setFocusLength(Number(e.target.value))}
              className="w-full rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => replayTutorialMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-2xl border border-[#D6BFA5] px-4 py-2.5 text-xs font-bold text-[#594536] hover:bg-[#F7F1E8] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay Starter Tutorial
          </button>

          <button
            onClick={() => profileMutation.mutate()}
            disabled={profileMutation.isPending}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#244B3C] px-6 py-2.5 text-sm font-semibold text-[#FFFDF9] hover:bg-[#19392E] cursor-pointer"
          >
            {profileMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Changes
          </button>
        </div>
      </div>

      <div className="habiterra-panel space-y-5 p-6 sm:p-8">
        <h2 className="text-lg font-bold text-[#244B3C]">Calendar & reminders</h2>
        <div className="rounded-2xl border border-[#D6BFA5]/60 bg-[#F7F1E8]/60 p-4">
          <div className="flex items-start gap-3"><CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-[#244B3C]" /><div className="min-w-0 flex-1"><h3 className="text-sm font-bold text-[#244B3C]">Google Calendar</h3><p className="mt-1 text-xs text-[#907B67]">Google events sync into your planner and scheduled HABITERRA tasks sync to your primary calendar automatically about every five minutes.</p><p className="mt-2 text-xs font-semibold text-[#594536]">{calendarStatus.data?.connected ? `Connected${calendarStatus.data.lastSyncedAt ? ` · last sync ${new Date(calendarStatus.data.lastSyncedAt).toLocaleString()}` : ''}` : calendarStatus.data?.configured ? 'Not connected' : 'Server OAuth credentials need setup'}</p><div className="mt-3 flex flex-wrap gap-2">{calendarStatus.data?.connected ? <><button onClick={() => syncGoogleMutation.mutate()} disabled={syncGoogleMutation.isPending} className="rounded-xl bg-[#244B3C] px-4 py-2 text-xs font-bold text-white">{syncGoogleMutation.isPending ? 'Syncing…' : 'Sync now'}</button><button onClick={() => disconnectGoogleMutation.mutate()} disabled={disconnectGoogleMutation.isPending} className="rounded-xl border border-[#D6BFA5] bg-white px-4 py-2 text-xs font-bold text-[#594536]">Disconnect</button></> : <button onClick={() => connectGoogleMutation.mutate()} disabled={!calendarStatus.data?.configured || connectGoogleMutation.isPending} className="rounded-xl bg-[#244B3C] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{connectGoogleMutation.isPending ? 'Opening Google…' : 'Connect Google Calendar'}</button>}</div></div></div>
        </div>
        <div className="rounded-2xl border border-[#D6BFA5]/60 bg-[#F7F1E8]/60 p-4">
          <div className="flex items-start gap-3"><BellRing className="mt-0.5 h-5 w-5 shrink-0 text-[#244B3C]" /><div className="min-w-0 flex-1"><h3 className="text-sm font-bold text-[#244B3C]">Reminders that work with HABITERRA closed</h3><p className="mt-1 text-xs text-[#907B67]">Web Push sends a notification when a focus timer reaches zero and before or at the end of scheduled work blocks.</p><button onClick={() => pushEnabled ? void disablePush() : void enablePush()} className={`mt-3 rounded-xl px-4 py-2 text-xs font-bold ${pushEnabled ? 'border border-[#D6BFA5] bg-white text-[#594536]' : 'bg-[#244B3C] text-white'}`}>{pushEnabled ? 'Disable server reminders' : 'Enable server reminders'}</button></div></div>
        </div>
      </div>

      {/* Password Update */}
      <div className="habiterra-panel p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-[#244B3C]" />
          <h2 className="text-lg font-bold text-[#244B3C]">Change Password</h2>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <input
            type="password"
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
          />
          <input
            type="password"
            placeholder="New password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
          />
          <input
            type="password"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="rounded-2xl border border-[#D6BFA5] bg-[#FFFDF9] px-4 py-2.5 text-sm"
          />
        </div>
        <button
          onClick={() => passwordMutation.mutate()}
          disabled={passwordMutation.isPending}
          className="rounded-2xl bg-[#244B3C] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#19392E] cursor-pointer"
        >
          Update Password
        </button>
      </div>

      {/* Session & Account Danger Zone */}
      <div className="habiterra-card p-6 flex flex-wrap items-center justify-between gap-4 border-[#EBC8C8]">
        <div>
          <h3 className="font-bold text-[#244B3C]">Account Session & Deletion</h3>
          <p className="text-xs text-[#907B67]">
            Sign out cleanly or permanently delete your account and virtual island.
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-[#D6BFA5] px-4 py-2.5 text-xs font-bold text-[#594536] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
          <button
            onClick={() => setDeleteModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F3DEDC] px-4 py-2.5 text-xs font-bold text-[#9b4444] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Account
          </button>
        </div>
      </div>

      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#19392E]/40 p-4 backdrop-blur-xs">
          <div className="habiterra-panel w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#9b4444]">Permanently Delete Account?</h3>
            <p className="text-xs text-[#594536]">
              This removes your profile, tasks, focus logs, wallet, inventory, and virtual island. Type <strong>DELETE</strong> below to confirm.
            </p>
            <input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="w-full rounded-2xl border border-[#EBC8C8] bg-[#FFFDF9] px-4 py-2.5 text-sm"
            />
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setDeleteModalOpen(false)}
                className="rounded-2xl border border-[#D6BFA5] px-4 py-2 text-xs font-bold text-[#594536]"
              >
                Cancel
              </button>
              <button
                disabled={deleteConfirmText !== 'DELETE' || deleteAccountMutation.isPending}
                onClick={() => deleteAccountMutation.mutate()}
                className="rounded-2xl bg-[#9b4444] px-4 py-2 text-xs font-bold text-[#FFFDF9] disabled:opacity-50 cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
