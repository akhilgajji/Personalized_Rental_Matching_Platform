import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, RefreshCw } from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { useAuth } from '../app/AuthContext';
import { EmptyState, LoadingState } from '../components/common/StateViews';

export function NotificationsPage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const notifQ = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: rentalApi.listNotifications,
    refetchOnMount: 'always',
  });
  const prefsQ = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: rentalApi.getNotificationPreferences,
  });

  const [prefs, setPrefs] = useState({
    in_app_enabled: true,
    email_enabled: true,
    sms_enabled: false,
    quiet_hours_start: '22:00',
    quiet_hours_end: '07:00',
  });
  const [msg, setMsg] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  useEffect(() => {
    if (prefsQ.data) {
      setPrefs({
        in_app_enabled: prefsQ.data.in_app_enabled,
        email_enabled: prefsQ.data.email_enabled,
        sms_enabled: prefsQ.data.sms_enabled,
        quiet_hours_start: prefsQ.data.quiet_hours_start || '22:00',
        quiet_hours_end: prefsQ.data.quiet_hours_end || '07:00',
      });
    }
  }, [prefsQ.data]);

  const markReadM = useMutation({
    mutationFn: (id: number) => rentalApi.markNotificationRead(id),
    onSuccess: (_, id) => {
      qc.setQueryData(['notifications', user?.id], (old: any) => {
        if (!old || !Array.isArray(old.items)) return old;
        const nextItems = old.items.map((n: any) => (n.id === id ? { ...n, is_read: true } : n));
        return {
          ...old,
          unread_count: nextItems.filter((n: any) => !n.is_read).length,
          items: nextItems,
        };
      });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['landlord-notifications'] });
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
      qc.invalidateQueries({ queryKey: ['admin-notifications'] });
    },
  });

  const runRemindersM = useMutation({
    mutationFn: () => rentalApi.runReminders(),
    onSuccess: (res: any) => {
      setMsg(
        res.summary ||
          `Evaluated ${res.upcoming_bills_count ?? 0} upcoming bill(s): ${res.reminders_generated} new personalized reminder(s) generated.`
      );
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
      qc.invalidateQueries({ queryKey: ['my-payments'] });
    },
  });

  const savePrefsM = useMutation({
    mutationFn: () => rentalApi.updateNotificationPreferences(prefs),
    onSuccess: () => setMsg('Channel & quiet-hours preferences updated!'),
  });

  if (notifQ.isLoading) return <LoadingState message="Loading notifications..." />;

  const items = notifQ.data?.items || [];
  const unreadItems = items.filter((n) => !n.is_read);
  const filteredUnreadItems =
    categoryFilter === 'all'
      ? unreadItems
      : unreadItems.filter((n) => n.event_type === categoryFilter);

  const CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'new_match', label: 'New Matches' },
    { id: 'price_change', label: 'Price Changes' },
    { id: 'availability_change', label: 'Availability' },
    { id: 'booking_reminder', label: 'Bookings' },
    { id: 'rent_bill_reminder', label: 'Rent & Bills' },
    { id: 'agreement_expiry', label: 'Agreement Expiry' },
    { id: 'maintenance_update', label: 'Maintenance' },
  ];

  return (
    <div className={embedded ? 'space-y-6' : 'mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8'}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Bell className="h-6 w-6 text-indigo-600" /> Smart Alerts & Notification Center
          </h1>
          <p className="text-sm text-slate-500">
            Agentic AI monitors upcoming rent, electricity, water, maintenance bills, agreement expiry, price changes, and matches.
          </p>
        </div>
        <button
          type="button"
          disabled={runRemindersM.isPending}
          onClick={() => runRemindersM.mutate()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${runRemindersM.isPending ? 'animate-spin' : ''}`} />
          {runRemindersM.isPending ? 'Scanning Upcoming Bills...' : 'Run AI Payment & Alert Monitor'}
        </button>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          {msg}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter(cat.id)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              categoryFilter === cat.id
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-3">
          {filteredUnreadItems.length === 0 ? (
            <EmptyState title="No unread alerts" description="You are all caught up." />
          ) : (
            filteredUnreadItems.map((n) => (
              <div
                key={n.id}
                className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                      {n.event_type.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-slate-400">{new Date(n.sent_at).toLocaleString()}</span>
                  </div>
                  <p className="font-bold text-sm text-slate-900">{n.title}</p>
                  <p className="text-slate-700">{n.message}</p>
                </div>
                <button
                  type="button"
                  disabled={markReadM.isPending}
                  onClick={() => markReadM.mutate(n.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 shrink-0 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" /> Mark Read
                </button>
              </div>
            ))
          )}
        </div>

        {/* Channel Preferences */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm h-fit space-y-4 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Channel & Quiet Hours</h2>
          <label className="flex items-center justify-between">
            <span>In-App Notifications</span>
            <input
              type="checkbox"
              checked={prefs.in_app_enabled}
              onChange={(e) => setPrefs({ ...prefs, in_app_enabled: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between">
            <span>Email Alerts</span>
            <input
              type="checkbox"
              checked={prefs.email_enabled}
              onChange={(e) => setPrefs({ ...prefs, email_enabled: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between">
            <span>SMS Alerts</span>
            <input
              type="checkbox"
              checked={prefs.sms_enabled}
              onChange={(e) => setPrefs({ ...prefs, sms_enabled: e.target.checked })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Quiet Start</label>
              <input
                type="time"
                value={prefs.quiet_hours_start}
                onChange={(e) => setPrefs({ ...prefs, quiet_hours_start: e.target.value })}
                className="w-full rounded border border-slate-300 px-2 py-1"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Quiet End</label>
              <input
                type="time"
                value={prefs.quiet_hours_end}
                onChange={(e) => setPrefs({ ...prefs, quiet_hours_end: e.target.value })}
                className="w-full rounded border border-slate-300 px-2 py-1"
              />
            </div>
          </div>
          <button
            onClick={() => savePrefsM.mutate()}
            className="w-full rounded-xl bg-slate-900 py-2 font-semibold text-white hover:bg-indigo-600"
          >
            Save Preferences
          </button>
        </div>
      </div>
    </div>
  );
}
