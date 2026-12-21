import { useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  Check,
  FileText,
  Flag,
  LayoutDashboard,
  ShieldCheck,
  Sparkles,
  Star,
  User,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { EmptyState, LoadingState } from '../components/common/StateViews';
import { RentMatchMenuItem, RentMatchShell } from '../components/dashboard/RentMatchShell';
import { AreaIntelligenceWorkspace } from '../components/property/AreaIntelligenceWorkspace';
import { AiMatchPage } from './AiMatchPage';
import { MaintenanceWorkspace } from './MaintenancePage';
import { NotificationsPage } from './NotificationsPage';
import { ProfileEditor } from './ProfilePage';
import { ReviewItem } from '../types';
import { formatCurrency } from '../utils/format';

const INITIAL_USER_FORM = {
  name: '',
  email: '',
  phone: '',
  password: '',
  role: 'tenant',
  city: '',
  occupation: '',
};

export function AdminDashboardPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const searchFilter = (searchParams.get('q') || '').trim().toLowerCase();

  const [notes, setNotes] = useState<Record<number, string>>({});
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [userForm, setUserForm] = useState({ ...INITIAL_USER_FORM });
  const [userFeedback, setUserFeedback] = useState('');
  const [userError, setUserError] = useState('');

  const pendingQ = useQuery({
    queryKey: ['admin-pending'],
    queryFn: rentalApi.getPendingProperties,
    refetchOnMount: 'always',
  });
  const catalogQ = useQuery({
    queryKey: ['admin-published-catalog'],
    queryFn: () => rentalApi.listProperties({ page_size: 100 }),
  });
  const reportsQ = useQuery({
    queryKey: ['admin-reports'],
    queryFn: rentalApi.getAdminReports,
    refetchOnMount: 'always',
  });
  const usersQ = useQuery({
    queryKey: ['admin-users'],
    queryFn: rentalApi.getAdminUsers,
    refetchOnMount: 'always',
  });
  const auditQ = useQuery({
    queryKey: ['admin-audit'],
    queryFn: rentalApi.getAuditLogs,
    refetchOnMount: 'always',
  });
  const alertsQ = useQuery({
    queryKey: ['admin-notifications'],
    queryFn: rentalApi.listNotifications,
  });

  const catalogProps = catalogQ.data?.items || [];
  const allReviewsQ = useQuery({
    queryKey: ['admin-all-reviews'],
    queryFn: rentalApi.listAdminReviews,
    refetchOnMount: 'always',
  });

  const modMutation = useMutation({
    mutationFn: ({ id, decision, note }: { id: number; decision: string; note: string }) =>
      rentalApi.moderateProperty(id, decision, note),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-pending'] });
      qc.invalidateQueries({ queryKey: ['admin-published-catalog'] });
      qc.invalidateQueries({ queryKey: ['admin-reports'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
    },
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      rentalApi.createAdminUser({
        name: userForm.name,
        email: userForm.email,
        phone: userForm.phone || undefined,
        password: userForm.password,
        role: userForm.role,
        city: userForm.city || undefined,
        occupation: userForm.occupation || undefined,
      }),
    onSuccess: (created: any) => {
      setUserError('');
      setUserFeedback(`User profile "${created.name}" (${created.role}) created and added to directory!`);
      setUserForm({ ...INITIAL_USER_FORM });
      setShowCreateUser(false);
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-reports'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
    },
    onError: (err: any) => {
      setUserFeedback('');
      const detail = err.response?.data?.detail;
      setUserError(
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail)
            ? detail.map((d: any) => d.msg).join(', ')
            : 'Failed to create user profile.'
      );
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, next }: { id: number; next: 'active' | 'suspended' }) =>
      rentalApi.updateAdminUserStatus(id, next),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
    },
  });

  if (pendingQ.isLoading) return <LoadingState message="Loading admin dashboard..." />;

  const stats = reportsQ.data?.stats;
  const reviewReports = reportsQ.data?.review_reports || [];
  const pending = pendingQ.data?.items || [];
  const users = usersQ.data?.items || [];
  const logs = auditQ.data?.items || [];
  const unreadAlerts = alertsQ.data?.unread_count || 0;
  const allReviews = allReviewsQ.data?.items || [];
  const adminManagerRated = allReviews.filter((r) => r.manager_rating != null);
  const adminAvgPropRating =
    allReviews.length > 0
      ? (allReviews.reduce((s, r) => s + r.overall_rating, 0) / allReviews.length).toFixed(1)
      : '—';
  const adminAvgMgrRating =
    adminManagerRated.length > 0
      ? (
          adminManagerRated.reduce((s, r) => s + Number(r.manager_rating || 0), 0) /
          adminManagerRated.length
        ).toFixed(1)
      : '—';

  const filteredUsers = searchFilter
    ? users.filter((u: any) =>
        `${u.id} ${u.name} ${u.email} ${u.role} ${u.city || ''}`
          .toLowerCase()
          .includes(searchFilter)
      )
    : users;

  const filteredPending = searchFilter
    ? pending.filter((p: any) =>
        `${p.id} ${p.title} ${p.city} ${p.locality} ${p.owner_name || ''}`
          .toLowerCase()
          .includes(searchFilter)
      )
    : pending;

  const filteredPublished = searchFilter
    ? catalogProps.filter((p) =>
        `${p.id} ${p.title} ${p.city} ${p.locality} ${p.property_type}`
          .toLowerCase()
          .includes(searchFilter)
      )
    : catalogProps;

  const menuItems: RentMatchMenuItem[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard/admin', end: true },
    { id: 'users', label: 'Manage Users', icon: Users, to: '/dashboard/admin/users' },
    {
      id: 'properties',
      label: 'Manage Properties',
      icon: Building2,
      to: '/dashboard/admin/properties',
      badge: pending.length || catalogProps.length,
    },
    {
      id: 'ai-monitoring',
      label: 'AI Matching Monitoring',
      icon: Sparkles,
      to: '/dashboard/admin/ai-monitoring',
    },
    {
      id: 'area-intelligence',
      label: 'Area Intelligence Data',
      icon: BarChart3,
      to: '/dashboard/admin/area-intelligence',
    },
    {
      id: 'feedback',
      label: 'Feedback and Ratings',
      icon: Star,
      to: '/dashboard/admin/feedback',
    },
    {
      id: 'maintenance',
      label: 'Maintenance Overview',
      icon: Wrench,
      to: '/dashboard/admin/maintenance',
    },
    { id: 'reports', label: 'Reports', icon: FileText, to: '/dashboard/admin/reports' },
  ];

  const usersWithPreferences = users.filter(
    (u: any) =>
      u.preferred_location ||
      u.budget_max ||
      (u.preferred_types && u.preferred_types.length > 0) ||
      (u.preferred_amenities && u.preferred_amenities.length > 0)
  );

  return (
    <RentMatchShell
      roleSubtitle="Super Admin"
      brandHomeTo="/dashboard/admin"
      items={menuItems}
      alertsTo="/dashboard/admin/alerts"
      profileTo="/dashboard/admin/profile"
      alertsCount={unreadAlerts}
      searchPlaceholder="Search users, properties, or IDs..."
      onSearchSubmit={(query) => {
        navigate(
          query
            ? `/dashboard/admin/users?q=${encodeURIComponent(query)}`
            : '/dashboard/admin/users'
        );
      }}
      sidebarCta={{
        title: 'Platform Health',
        subtitle: 'All systems running smoothly.',
        buttonLabel: 'View System Status',
        to: '/dashboard/admin/reports',
        variant: 'light',
        icon: ShieldCheck,
      }}
    >
      {userFeedback && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs font-semibold text-teal-900">
          {userFeedback}
        </div>
      )}
      {userError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {userError}
        </div>
      )}

      <Routes>
        <Route
          index
          element={
            <div className="space-y-6">
              {/* Hero Welcome Section — exact Admin hero image */}
              <section className="overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-xs">
                <img
                  src="/images/admin-hero.jpg"
                  alt="Welcome Admin - Find - Match - Move On"
                  className="block w-full h-auto object-cover"
                />
              </section>

              {/* Quick Admin Access Strip */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  {
                    to: '/dashboard/admin/users',
                    label: 'Manage Users',
                    value: users.length,
                    sub: 'registered profiles',
                  },
                  {
                    to: '/dashboard/admin/properties',
                    label: 'Pending Verification',
                    value: pending.length,
                    sub: `${stats?.published_properties ?? catalogProps.length} published`,
                  },
                  {
                    to: '/dashboard/admin/feedback',
                    label: 'Feedback & Reports',
                    value: reviewReports.length,
                    sub: `${allReviews.length} property reviews`,
                  },
                  {
                    to: '/dashboard/admin/reports',
                    label: 'System Reports',
                    value: logs.length,
                    sub: `${stats?.open_maintenance ?? 0} open maintenance`,
                  },
                ].map((card) => (
                  <Link
                    key={card.to}
                    to={card.to}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition hover:border-teal-300 hover:shadow-sm"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {card.label}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900">{card.value}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-teal-600">{card.sub} →</p>
                  </Link>
                ))}
              </div>
            </div>
          }
        />

        {/* 1. Manage Users */}
        <Route
          path="users"
          element={
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <Users className="h-6 w-6 text-teal-600" /> Manage Users ({filteredUsers.length})
                  </h1>
                  <p className="text-sm text-slate-500">
                    Create new user profiles, inspect saved preferences, and manage account access.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateUser((s) => !s)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  <UserPlus className="h-4 w-4" /> {showCreateUser ? 'Close Form' : 'Create User Profile'}
                </button>
              </div>

              {showCreateUser && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createUserMutation.mutate();
                  }}
                  className="rounded-2xl border border-teal-100 bg-white p-6 shadow-2xs space-y-4 text-xs"
                >
                  <h2 className="text-sm font-bold text-slate-900">Add New User Profile</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                      <input
                        required
                        minLength={2}
                        placeholder="Full Name"
                        value={userForm.name}
                        onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Email *</label>
                      <input
                        type="email"
                        required
                        placeholder="user@example.com"
                        value={userForm.email}
                        onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Password (min 8 chars) *</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        placeholder="••••••••"
                        value={userForm.password}
                        onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Role *</label>
                      <select
                        value={userForm.role}
                        onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      >
                        <option value="tenant">Tenant</option>
                        <option value="guest">Guest</option>
                        <option value="landlord">Landlord</option>
                        <option value="property_manager">Property Manager</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Phone</label>
                      <input
                        placeholder="+91..."
                        value={userForm.phone}
                        onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">City</label>
                      <input
                        placeholder="e.g. Bengaluru"
                        value={userForm.city}
                        onChange={(e) => setUserForm({ ...userForm, city: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Occupation</label>
                      <input
                        placeholder="e.g. Software Engineer"
                        value={userForm.occupation}
                        onChange={(e) => setUserForm({ ...userForm, occupation: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={createUserMutation.isPending}
                    className="rounded-xl bg-teal-600 px-5 py-2 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    {createUserMutation.isPending ? 'Creating Profile...' : 'Create User Profile'}
                  </button>
                </form>
              )}

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-3">
                {filteredUsers.length === 0 ? (
                  <EmptyState title="No matching users" description="Adjust your search filter or create a new user profile." />
                ) : (
                  filteredUsers.map((u: any) => (
                    <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4 text-xs">
                      <div className="space-y-1">
                        <p className="font-bold text-sm text-slate-900">
                          #{u.id} • {u.name} ({u.email})
                        </p>
                        <p className="text-slate-600">
                          <span className="uppercase font-semibold text-teal-700">{u.role.replace('_', ' ')}</span>
                          {u.city ? ` • City: ${u.city}` : ''}
                          {u.occupation ? ` • Occupation: ${u.occupation}` : ''}
                          {u.phone ? ` • Phone: ${u.phone}` : ''}
                        </p>
                        {(u.preferred_location || u.budget_max || (u.preferred_types && u.preferred_types.length > 0)) && (
                          <p className="text-[11px] text-slate-500">
                            Preferences:
                            {u.preferred_location ? ` Location: ${u.preferred_location}` : ''}
                            {u.budget_max ? ` • Max Budget: ${u.budget_max}` : ''}
                            {u.preferred_types?.length ? ` • Types: ${u.preferred_types.join(', ')}` : ''}
                            {u.preferred_amenities?.length ? ` • Amenities: ${u.preferred_amenities.join(', ')}` : ''}
                          </p>
                        )}
                        {u.bio && <p className="text-[11px] text-slate-500 italic">"{u.bio}"</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 font-bold uppercase ${
                            u.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {u.status}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            toggleStatusMutation.mutate({
                              id: u.id,
                              next: u.status === 'active' ? 'suspended' : 'active',
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {u.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            </div>
          }
        />

        {/* 2. Manage Properties */}
        <Route
          path="properties"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="h-6 w-6 text-teal-600" /> Manage Properties ({filteredPending.length} Pending • {filteredPublished.length} Published)
                </h1>
                <p className="text-sm text-slate-500">
                  Review submitted listings with AI quality scores, approve or return drafts, and monitor published inventory.
                </p>
              </div>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                <h2 className="text-base font-bold text-slate-900">Verification Queue ({filteredPending.length})</h2>
                {filteredPending.length === 0 ? (
                  <EmptyState title="Queue is clear" description="All submitted listings have been reviewed." />
                ) : (
                  <div className="space-y-4">
                    {filteredPending.map((p: any) => (
                      <div key={p.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-slate-900">#{p.id} • {p.title}</p>
                            <p className="text-slate-500">
                              {p.property_type.toUpperCase()} • {p.locality}, {p.city} • Owner: {p.owner_name}
                            </p>
                          </div>
                          <span className="rounded-full bg-teal-50 border border-teal-100 px-3 py-1 font-bold text-teal-800">
                            Quality Score: {p.quality_report?.quality_score}/100
                          </span>
                        </div>
                        {p.quality_report?.warnings?.length > 0 && (
                          <p className="text-amber-700">AI Warnings: {p.quality_report.warnings.join(' | ')}</p>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <input
                            placeholder="Moderation note (optional)"
                            value={notes[p.id] || ''}
                            onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              modMutation.mutate({
                                id: p.id,
                                decision: 'published',
                                note: notes[p.id] || 'Verified and approved.',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" /> Approve & Publish
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              modMutation.mutate({
                                id: p.id,
                                decision: 'draft',
                                note: notes[p.id] || 'Returned to draft for corrections.',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
                          >
                            <X className="h-3.5 w-3.5" /> Return to Draft
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                <h2 className="text-base font-bold text-slate-900">Published Catalog ({filteredPublished.length})</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                  {filteredPublished.map((p) => (
                    <div key={p.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Link to={`/properties/${p.id}`} className="font-bold text-slate-900 hover:text-teal-700 truncate">
                          #{p.id} • {p.title}
                        </Link>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                          {p.status}
                        </span>
                      </div>
                      <p className="text-slate-500">{p.property_type.toUpperCase()} • {p.locality}, {p.city}</p>
                      <p className="font-semibold text-slate-800">
                        {p.prices[0] ? `${formatCurrency(p.prices[0].amount)}/${p.prices[0].billing_period}` : 'Contact'} • Rating: {p.avg_rating > 0 ? p.avg_rating.toFixed(1) : 'New'}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          }
        />

        <Route path="moderation" element={<Navigate to="/dashboard/admin/properties" replace />} />

        {/* 3. AI Matching Monitoring */}
        <Route
          path="ai-monitoring"
          element={
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Matchable Properties</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">{catalogProps.length}</p>
                  <p className="text-xs text-teal-600 mt-0.5">Published & indexed</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Active User Preference Profiles</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">{usersWithPreferences.length}</p>
                  <p className="text-xs text-teal-600 mt-0.5">of {users.length} total users</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Optimization Engine</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">GA + Hard Filters</p>
                  <p className="text-xs text-emerald-600 mt-0.5">Healthy • 6 weighted dimensions</p>
                </div>
              </div>
              <AiMatchPage embedded />
            </div>
          }
        />

        {/* 4. Area Intelligence Data */}
        <Route
          path="area-intelligence"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="h-6 w-6 text-teal-600" /> Area Intelligence Data
                </h1>
                <p className="text-sm text-slate-500">
                  Audit locality summaries, map coordinates, and nearby colleges, hospitals, transit, and restaurants.
                </p>
              </div>
              <AreaIntelligenceWorkspace />
            </div>
          }
        />

        {/* 5. Feedback and Ratings */}
        <Route
          path="feedback"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Star className="h-6 w-6 text-teal-600" /> Feedback and Ratings ({allReviews.length} Reviews • {reviewReports.length} Reports)
                </h1>
                <p className="text-sm text-slate-500">
                  Monitor tenant feedback, property manager ratings, preference-fit scores, and flagged review reports across all properties.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Total Feedback</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">{allReviews.length}</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Property Rating</p>
                  <p className="mt-1 text-2xl font-extrabold text-amber-600">{adminAvgPropRating} / 5</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Manager Rating</p>
                  <p className="mt-1 text-2xl font-extrabold text-teal-700">{adminAvgMgrRating} / 5</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Flagged Reports</p>
                  <p className="mt-1 text-2xl font-extrabold text-rose-600">{reviewReports.length}</p>
                </div>
              </div>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Flag className="h-4 w-4 text-amber-600" /> Flagged Review Reports ({reviewReports.length})
                </h2>
                {reviewReports.length === 0 ? (
                  <EmptyState title="No flagged review reports" description="User-reported reviews requiring moderation appear here." />
                ) : (
                  <div className="space-y-2.5">
                    {reviewReports.map((rr: any) => (
                      <div key={rr.id} className="rounded-xl bg-slate-50 p-3.5 text-xs space-y-1">
                        <div className="flex justify-between font-bold text-slate-800">
                          <span>Report #{rr.id} (Review #{rr.review_id})</span>
                          <span className="uppercase text-amber-700">{rr.status}</span>
                        </div>
                        <p className="text-slate-600">Reason: {rr.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-3">
                <h2 className="text-base font-bold text-slate-900">All Property & Manager Feedback ({allReviews.length})</h2>
                {allReviews.length === 0 ? (
                  <EmptyState title="No reviews published yet" description="Tenant stay reviews and preference ratings will appear here." />
                ) : (
                  <div className="space-y-3">
                    {allReviews.map((rev: ReviewItem) => (
                      <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-2">
                        <div className="flex flex-wrap justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm text-slate-900">{rev.property_title}</p>
                            <p className="text-[11px] text-slate-500">
                              Tenant: <strong>{rev.author_name}</strong> • Property Manager: <strong>{rev.owner_name || 'N/A'}</strong>
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {rev.preference_fit != null && (
                              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-700">
                                Preference Fit: {rev.preference_fit.toFixed(1)}/5
                              </span>
                            )}
                            {rev.manager_rating != null && (
                              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 font-semibold text-sky-700">
                                Manager: {rev.manager_rating.toFixed(1)}/5
                              </span>
                            )}
                            <span className="font-bold text-amber-600">{rev.overall_rating.toFixed(1)} / 5</span>
                          </div>
                        </div>
                        {(rev.preference_tags || []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {rev.preference_tags!.map((tag) => (
                              <span key={tag} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="text-slate-700">{rev.review_text}</p>
                        {rev.manager_feedback && (
                          <p className="rounded-lg bg-white p-2.5 text-slate-700 border border-slate-200">
                            <strong>Manager Feedback:</strong> {rev.manager_feedback}
                          </p>
                        )}
                        {rev.responses.map((resp) => (
                          <div key={resp.id} className="rounded-lg bg-white p-2.5 text-teal-900 border border-teal-100">
                            <strong>Owner Response:</strong> {resp.response_text}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          }
        />

        {/* 6. Maintenance Overview */}
        <Route
          path="maintenance"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="h-6 w-6 text-teal-600" /> Maintenance Overview
                </h1>
                <p className="text-sm text-slate-500">
                  Track all maintenance requests, emergency triage flags, and resolution progress across properties.
                </p>
              </div>
              <MaintenanceWorkspace />
            </div>
          }
        />

        {/* 7. Smart Alerts and Notifications */}
        <Route path="alerts" element={<NotificationsPage embedded />} />

        {/* 8. Reports & Audit Logs */}
        <Route
          path="reports"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="h-6 w-6 text-teal-600" /> Platform Reports & System Status
                </h1>
                <p className="text-sm text-slate-500">
                  Live platform telemetry, system health summary, and immutable audit trail.
                </p>
              </div>

              {stats && (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {Object.entries(stats).map(([k, v]) => (
                    <div key={k} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                      <p className="text-[11px] font-semibold uppercase text-slate-500">{k.replace('_', ' ')}</p>
                      <p className="mt-1 text-3xl font-extrabold text-slate-900">{String(v)}</p>
                    </div>
                  ))}
                </div>
              )}

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-3">
                <h2 className="text-base font-bold text-slate-900">System Audit Logs ({logs.length})</h2>
                {logs.length === 0 ? (
                  <EmptyState title="No audit logs yet" description="Listing creations, edits, and moderation actions are logged here." />
                ) : (
                  <div className="space-y-2.5">
                    {logs.map((l: any) => (
                      <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3.5 text-xs">
                        <p className="font-bold text-slate-800">
                          {l.action} ({l.entity_type} #{l.entity_id})
                        </p>
                        <p className="text-slate-500">{l.created_at}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          }
        />

        <Route path="audit" element={<Navigate to="/dashboard/admin/reports" replace />} />

        {/* Profile */}
        <Route
          path="profile"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <User className="h-6 w-6 text-teal-600" /> Administrator Profile
                </h1>
                <p className="text-sm text-slate-500">Manage your Super Admin account details.</p>
              </div>
              <ProfileEditor />
            </div>
          }
        />

        <Route path="*" element={<Navigate to="/dashboard/admin" replace />} />
      </Routes>
    </RentMatchShell>
  );
}
