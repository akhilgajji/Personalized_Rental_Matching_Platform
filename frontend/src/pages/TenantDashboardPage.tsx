import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarCheck,
  CreditCard,
  FileText,
  Heart,
  LayoutDashboard,
  MessageSquare,
  Pencil,
  Sparkles,
  Star,
  Target,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { useAuth } from '../app/AuthContext';
import { EmptyState, LoadingState } from '../components/common/StateViews';
import { TenantDashboardShell, TenantMenuItem } from '../components/dashboard/TenantDashboardShell';
import {
  AlertsFeedCard,
  FeedAlertRow,
  KpiStatCard,
  WelcomeHeroBanner,
} from '../components/dashboard/DashboardWidgets';
import { PropertyCard } from '../components/property/PropertyCard';
import { AreaIntelligenceWorkspace } from '../components/property/AreaIntelligenceWorkspace';
import { useSavedProperties } from '../hooks/useSavedProperties';
import { ProfileEditor } from './ProfilePage';
import { AiMatchPage } from './AiMatchPage';
import { CompareNegotiatePage } from './CompareNegotiatePage';
import { MaintenanceWorkspace } from './MaintenancePage';
import { NotificationsPage } from './NotificationsPage';
import { Property } from '../types';
import { formatCurrency } from '../utils/format';
import { emitBookingSync, subscribeBookingSync } from '../utils/bookingSync';

const DEFAULT_PREFERENCE_TAGS = [
  'Budget Match',
  'Preferred Location',
  'Amenities Match',
  'Property Type Fit',
  'Clean & Well Maintained',
  'Responsive Host',
];

function computePreferenceScore(prop: Property, prefs: any): number {
  let score = 78;
  if (prop.avg_rating > 0) score += Math.min(8, Math.round(prop.avg_rating * 1.5));
  if (!prefs) return Math.min(98, score + 10);

  if (
    prefs.preferred_location &&
    `${prop.city} ${prop.locality}`.toLowerCase().includes(String(prefs.preferred_location).toLowerCase())
  ) {
    score += 9;
  }
  const amount = prop.prices?.[0]?.amount;
  if (prefs.budget_max && amount && amount <= Number(prefs.budget_max)) {
    score += 6;
  }
  if (Array.isArray(prefs.preferred_types) && prefs.preferred_types.includes(prop.property_type)) {
    score += 4;
  }
  if (Array.isArray(prefs.preferred_amenities) && prefs.preferred_amenities.length > 0) {
    const propAmenities = (prop.amenities || []).map((a) => a.toLowerCase());
    const hits = prefs.preferred_amenities.filter((a: string) =>
      propAmenities.some((pa) => pa.includes(a.toLowerCase()))
    ).length;
    score += Math.min(6, hits * 2);
  }
  return Math.max(70, Math.min(99, score));
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function TenantDashboardPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [reviewBookingId, setReviewBookingId] = useState<{ bookingId: number; propertyId: number } | null>(null);
  const [reviewForm, setReviewForm] = useState({
    cleanliness: 5,
    maintenance: 5,
    amenities: 5,
    communication: 5,
    location: 5,
    overall_rating: 5,
    review_text: '',
  });
  const [selectedPropertyId, setSelectedPropertyId] = useState<number | ''>('');
  const [prefReviewForm, setPrefReviewForm] = useState({
    cleanliness: 5,
    maintenance: 5,
    amenities: 5,
    communication: 5,
    location: 5,
    preference_fit: 5,
    manager_rating: 5,
    overall_rating: 5,
    preference_tags: [] as string[],
    review_text: '',
    manager_feedback: '',
  });
  const [reviewMsg, setReviewMsg] = useState('');
  const [editingBookingId, setEditingBookingId] = useState<number | null>(null);
  const [editBookingForm, setEditBookingForm] = useState({
    start_date: '',
    end_date: '',
    billing_period: 'monthly',
    guests_count: 1,
  });
  const [confirmDeleteBookingId, setConfirmDeleteBookingId] = useState<number | null>(null);
  const [bookingActionMsg, setBookingActionMsg] = useState('');
  const [bookingActionErr, setBookingActionErr] = useState('');
  const [aiMonitorBanner, setAiMonitorBanner] = useState('');
  const [showAddBill, setShowAddBill] = useState(false);
  const [billForm, setBillForm] = useState({
    property_id: '',
    charge_type: 'electricity' as 'rent' | 'electricity' | 'water' | 'maintenance' | 'other',
    amount: '',
    due_date: '',
  });
  const ranMonitorForUserRef = useRef<number | null>(null);

  const bookingsQ = useQuery({
    queryKey: ['my-bookings', user?.id],
    queryFn: rentalApi.listBookings,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 3000,
  });
  const paymentsQ = useQuery({
    queryKey: ['my-payments', user?.id],
    queryFn: rentalApi.listPayments,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 3000,
  });
  const agreementsQ = useQuery({
    queryKey: ['my-agreements', user?.id],
    queryFn: rentalApi.listAgreements,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 3000,
  });
  const alertsQ = useQuery({
    queryKey: ['my-notifications', user?.id],
    queryFn: rentalApi.listNotifications,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 3000,
  });

  useEffect(() => {
    if (user?.id && ranMonitorForUserRef.current !== user.id) {
      ranMonitorForUserRef.current = user.id;
      rentalApi
        .runReminders()
        .then((res: any) => {
          qc.invalidateQueries({ queryKey: ['my-notifications'] });
          qc.invalidateQueries({ queryKey: ['notifications'] });
          qc.invalidateQueries({ queryKey: ['my-payments'] });
          qc.invalidateQueries({ queryKey: ['my-agreements'] });
          if (res?.reminders_generated > 0 || res?.upcoming_bills_count > 0) {
            setAiMonitorBanner(
              res.summary ||
                `AI Payment Monitor: ${res.upcoming_bills_count || 0} upcoming bill(s), ${res.reminders_generated || 0} alert(s) generated.`
            );
          }
        })
        .catch(() => {});
    }
  }, [user?.id, qc]);

  useEffect(() => {
    return subscribeBookingSync(() => {
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-payments'] });
      qc.invalidateQueries({ queryKey: ['my-agreements'] });
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
    });
  }, [qc]);
  const enquiriesQ = useQuery({ queryKey: ['my-enquiries'], queryFn: rentalApi.listEnquiries });
  const myReviewsQ = useQuery({ queryKey: ['my-reviews'], queryFn: rentalApi.listMyReviews });
  const myProfileQ = useQuery({ queryKey: ['my-profile', user?.id], queryFn: rentalApi.getMyProfile });
  const ticketsQ = useQuery({ queryKey: ['my-tickets-summary'], queryFn: () => rentalApi.listTickets() });
  const catalogQ = useQuery({
    queryKey: ['properties-for-tenant'],
    queryFn: () => rentalApi.listProperties({ page_size: 100 }),
  });
  const { savedItems } = useSavedProperties();

  const updateBookingMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Record<string, unknown> }) =>
      rentalApi.updateBooking(id, payload),
    onSuccess: (res: any) => {
      setBookingActionErr('');
      setBookingActionMsg(
        `Booking #${res.id} updated (${res.start_date} → ${res.end_date}, ${res.guests_count} guest(s)) — New quoted rent: ${formatCurrency(res.quoted_price)}.`
      );
      setEditingBookingId(null);
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['landlord-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-agreements'] });
      qc.invalidateQueries({ queryKey: ['my-payments'] });
      qc.invalidateQueries({ queryKey: ['landlord-notifications'] });
      emitBookingSync('edited');
    },
    onError: (err: any) => {
      setBookingActionMsg('');
      setBookingActionErr(err.response?.data?.detail || 'Could not update booking.');
    },
  });

  const deleteBookingMutation = useMutation({
    mutationFn: (id: number) => rentalApi.deleteBooking(id),
    onSuccess: (res: any) => {
      setBookingActionErr('');
      setBookingActionMsg(`Booking #${res.id} has been deleted.`);
      setConfirmDeleteBookingId(null);
      if (editingBookingId === res.id) setEditingBookingId(null);
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['landlord-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-agreements'] });
      qc.invalidateQueries({ queryKey: ['my-payments'] });
      qc.invalidateQueries({ queryKey: ['landlord-notifications'] });
      emitBookingSync('deleted');
    },
    onError: (err: any) => {
      setBookingActionMsg('');
      setBookingActionErr(err.response?.data?.detail || 'Could not delete booking.');
    },
  });

  const startEditBooking = (b: any) => {
    setBookingActionErr('');
    setBookingActionMsg('');
    setConfirmDeleteBookingId(null);
    setEditingBookingId(b.id);
    setEditBookingForm({
      start_date: b.start_date,
      end_date: b.end_date,
      billing_period: b.billing_period || 'monthly',
      guests_count: b.guests_count || 1,
    });
  };

  const markBillPaidMutation = useMutation({
    mutationFn: (paymentId: number) => rentalApi.markPaymentPaid(paymentId),
    onSuccess: () => {
      setBookingActionErr('');
      setBookingActionMsg('Bill marked as paid!');
      qc.invalidateQueries({ queryKey: ['my-payments'] });
    },
  });

  const addBillMutation = useMutation({
    mutationFn: () =>
      rentalApi.createPaymentBill({
        property_id: Number(billForm.property_id),
        charge_type: billForm.charge_type,
        amount: Number(billForm.amount),
        due_date: billForm.due_date,
      }),
    onSuccess: () => {
      setBookingActionErr('');
      setBookingActionMsg('Recurring bill added & AI payment monitor notified!');
      setShowAddBill(false);
      setBillForm({ property_id: '', charge_type: 'electricity', amount: '', due_date: '' });
      qc.invalidateQueries({ queryKey: ['my-payments'] });
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err: any) => {
      setBookingActionMsg('');
      setBookingActionErr(err.response?.data?.detail || 'Could not add recurring bill.');
    },
  });

  const reviewMutation = useMutation({
    mutationFn: () =>
      rentalApi.submitReview(reviewBookingId!.propertyId, {
        booking_id: reviewBookingId!.bookingId,
        ...reviewForm,
      }),
    onSuccess: () => {
      setReviewMsg('Verified stay review submitted! Thank you.');
      setReviewBookingId(null);
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-reviews'] });
    },
    onError: (err: any) => {
      setReviewMsg(err.response?.data?.detail || 'Could not submit review.');
    },
  });

  const prefReviewMutation = useMutation({
    mutationFn: () =>
      rentalApi.submitReview(Number(selectedPropertyId), {
        ...prefReviewForm,
      }),
    onSuccess: () => {
      setReviewMsg('Preference-based property feedback & rating published! Thank you.');
      setPrefReviewForm({
        cleanliness: 5,
        maintenance: 5,
        amenities: 5,
        communication: 5,
        location: 5,
        preference_fit: 5,
        manager_rating: 5,
        overall_rating: 5,
        preference_tags: [],
        review_text: '',
        manager_feedback: '',
      });
      qc.invalidateQueries({ queryKey: ['my-reviews'] });
      qc.invalidateQueries({ queryKey: ['manager-reviews'] });
      qc.invalidateQueries({ queryKey: ['admin-all-reviews'] });
      qc.invalidateQueries({ queryKey: ['reviews', Number(selectedPropertyId)] });
      qc.invalidateQueries({ queryKey: ['property', Number(selectedPropertyId)] });
      qc.invalidateQueries({ queryKey: ['search-properties'] });
      qc.invalidateQueries({ queryKey: ['featured-properties'] });
      qc.invalidateQueries({ queryKey: ['properties-for-tenant'] });
    },
    onError: (err: any) => {
      setReviewMsg(err.response?.data?.detail || 'Could not submit feedback.');
    },
  });

  const catalogProps = catalogQ.data?.items || [];
  const availableProps =
    savedItems.length > 0
      ? [...savedItems, ...catalogProps.filter((p) => !savedItems.some((s) => s.id === p.id))]
      : catalogProps;

  useEffect(() => {
    if (!selectedPropertyId && availableProps.length > 0) {
      setSelectedPropertyId(availableProps[0].id);
    }
  }, [availableProps, selectedPropertyId]);

  if (bookingsQ.isLoading) return <LoadingState message="Loading your tenant dashboard..." />;

  const bookings = bookingsQ.data?.items || [];
  const payments = paymentsQ.data?.items || [];
  const agreements = agreementsQ.data?.items || [];
  const alerts = alertsQ.data?.items || [];
  const unreadAlerts = alertsQ.data?.unread_count || 0;
  const enquiries = enquiriesQ.data?.items || [];
  const myReviews = myReviewsQ.data?.items || [];
  const tickets = ticketsQ.data?.items || [];
  const openTickets = tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
  const savedPrefs = myProfileQ.data?.preferences || myProfileQ.data?.saved_preferences || null;

  const rankedRecommendations = catalogProps
    .map((p) => ({ property: p, matchPct: computePreferenceScore(p, savedPrefs) }))
    .sort((a, b) => b.matchPct - a.matchPct);

  const dynamicTagOptions = Array.from(
    new Set([
      ...DEFAULT_PREFERENCE_TAGS,
      ...((savedPrefs?.preferred_amenities as string[] | undefined) || []),
    ])
  );

  const togglePrefTag = (tag: string) => {
    setPrefReviewForm((prev) => ({
      ...prev,
      preference_tags: prev.preference_tags.includes(tag)
        ? prev.preference_tags.filter((t) => t !== tag)
        : [...prev.preference_tags, tag],
    }));
  };

  const menuItems: TenantMenuItem[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard/tenant', end: true },
    { id: 'profile', label: 'My Profile', icon: User, to: '/dashboard/tenant/profile' },
    {
      id: 'recommendations',
      label: 'GenAI Recommendations',
      icon: Star,
      to: '/dashboard/tenant/recommendations',
    },
    {
      id: 'area-intelligence',
      label: 'Area Intelligence',
      icon: BarChart3,
      to: '/dashboard/tenant/area-intelligence',
    },
    {
      id: 'saved',
      label: 'Saved Properties',
      icon: Building2,
      to: '/dashboard/tenant/saved',
      badge: savedItems.length,
    },
    {
      id: 'bookings',
      label: 'My Bookings',
      icon: CalendarCheck,
      to: '/dashboard/tenant/bookings',
      badge: bookings.length,
    },
    {
      id: 'maintenance',
      label: 'Maintenance Requests',
      icon: Wrench,
      to: '/dashboard/tenant/maintenance',
      badge: openTickets.length,
    },
    {
      id: 'feedback',
      label: 'Move-Out Feedback',
      icon: MessageSquare,
      to: '/dashboard/tenant/feedback',
    },
  ];

  const firstName = user?.name?.split(' ')[0] || 'Tenant';

  const unreadAlertItems = alerts.filter((a) => !a.is_read);
  const alertRows: FeedAlertRow[] = unreadAlertItems.slice(0, 4).map((a) => ({
    id: a.id,
    title: a.title,
    subtitle: a.message,
    timeLabel: formatRelativeTime(a.sent_at),
    icon:
      a.event_type.includes('maintenance')
        ? Wrench
        : a.event_type.includes('booking') || a.event_type.includes('agreement')
          ? CalendarCheck
          : Bell,
    toneClass: a.event_type.includes('maintenance')
      ? 'bg-violet-50 text-violet-600'
      : a.event_type.includes('booking')
        ? 'bg-amber-50 text-amber-600'
        : 'bg-teal-50 text-teal-600',
  }));

  return (
    <TenantDashboardShell
      items={menuItems}
      alertsCount={unreadAlerts}
    >
      <Routes>
        <Route
          index
          element={
            <div className="flex min-h-[calc(100vh-8.5rem)] flex-col gap-6">
              {aiMonitorBanner && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-semibold text-teal-900">
                  <span>{aiMonitorBanner}</span>
                  <Link to="/dashboard/tenant/alerts" className="font-bold text-teal-700 underline">
                    View Smart Alerts →
                  </Link>
                </div>
              )}
              <WelcomeHeroBanner
                heading={`Welcome ${firstName} 👋`}
                description={`Here's your personalized rental dashboard. ${catalogProps.length} verified properties and ${rankedRecommendations.length} ranked AI matches are ready for you today.`}
                primaryCtaLabel="View AI Matches"
                primaryCtaTo="/dashboard/tenant/ai-matches"
                secondaryCtaLabel="Update Preferences"
                secondaryCtaTo="/dashboard/tenant/profile"
              />

              {/* 4 Clickable KPI Cards spanning full width */}
              <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
                <KpiStatCard
                  label="AI Matches"
                  value={catalogProps.length}
                  subtext="ranked live"
                  icon={Target}
                  tone="teal"
                  to="/dashboard/tenant/ai-matches"
                />
                <KpiStatCard
                  label="Saved"
                  value={savedItems.length}
                  subtext="shortlisted"
                  icon={Heart}
                  tone="rose"
                  to="/dashboard/tenant/saved"
                />
                <KpiStatCard
                  label="Alerts"
                  value={unreadAlerts}
                  subtext={`${alerts.length} total`}
                  icon={Bell}
                  tone="amber"
                  to="/dashboard/tenant/alerts"
                />
                <KpiStatCard
                  label="Open Complaints"
                  value={openTickets.length}
                  subtext={`${tickets.length} total`}
                  icon={Wrench}
                  tone="indigo"
                  to="/dashboard/tenant/maintenance"
                />
              </div>

              {/* Full-width equal-height bottom panels */}
              <div className="grid flex-1 gap-6 lg:grid-cols-2 items-stretch">
                <AlertsFeedCard
                  title="Smart Alerts"
                  seeAllTo="/dashboard/tenant/alerts"
                  rows={alertRows}
                  className="h-full"
                  emptyMessage="No smart alerts yet. Save searches or properties to receive price, availability, and reminder notifications."
                />

                {/* Quick Snapshot Links for Bookings, Bills & Feedback */}
                <section className="flex h-full flex-col justify-between gap-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-slate-900">Stays & Feedback</h2>
                      <Link
                        to="/dashboard/tenant/bookings"
                        className="text-xs font-semibold text-teal-600 hover:underline"
                      >
                        My Bookings
                      </Link>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-center text-xs">
                      <Link
                        to="/dashboard/tenant/bookings"
                        className="rounded-xl bg-slate-50 p-4 transition hover:bg-teal-50"
                      >
                        <p className="text-2xl font-extrabold text-slate-900">{bookings.length}</p>
                        <p className="mt-1 text-xs font-medium text-slate-500">Bookings</p>
                      </Link>
                      <Link
                        to="/dashboard/tenant/bookings"
                        className="rounded-xl bg-slate-50 p-4 transition hover:bg-teal-50"
                      >
                        <p className="text-2xl font-extrabold text-slate-900">{payments.length}</p>
                        <p className="mt-1 text-xs font-medium text-slate-500">Bills</p>
                      </Link>
                      <Link
                        to="/dashboard/tenant/feedback"
                        className="rounded-xl bg-slate-50 p-4 transition hover:bg-teal-50"
                      >
                        <p className="text-2xl font-extrabold text-slate-900">{myReviews.length}</p>
                        <p className="mt-1 text-xs font-medium text-slate-500">Reviews</p>
                      </Link>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-xs">
                    <span className="text-slate-600">
                      {bookings[0]
                        ? `Latest booking: ${bookings[0].property_title} (${bookings[0].status})`
                        : 'Track your booked rooms, payment schedule, and stay feedback.'}
                    </span>
                    <Link
                      to="/dashboard/tenant/feedback"
                      className="font-semibold text-teal-700 hover:underline"
                    >
                      Give Feedback →
                    </Link>
                  </div>
                </section>
              </div>
            </div>
          }
        />

        <Route
          path="profile"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <User className="h-6 w-6 text-teal-600" /> My Profile & Preferences
                </h1>
                <p className="text-sm text-slate-500">
                  Manage your personal details, budget targets, preferred amenities, and AI lifestyle extraction.
                </p>
              </div>
              <ProfileEditor />
            </div>
          }
        />
        <Route path="ai-matches" element={<AiMatchPage embedded />} />

        <Route
          path="recommendations"
          element={
            <div className="space-y-8">
              <CompareNegotiatePage embedded />
              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
                  <MessageSquare className="h-5 w-5 text-teal-600" /> Sent Enquiries & Negotiations ({enquiries.length})
                </h2>
                {enquiries.length === 0 ? (
                  <EmptyState
                    title="No enquiries sent yet"
                    description="Draft and send a custom negotiation message above to contact a landlord."
                  />
                ) : (
                  <div className="space-y-3">
                    {enquiries.map((eq: any) => (
                      <div key={eq.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Link to={`/properties/${eq.property_id}`} className="font-bold text-slate-900 hover:text-teal-700">
                            {eq.property_title}
                          </Link>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-bold uppercase text-teal-700 border border-teal-100">
                            {eq.status}
                          </span>
                        </div>
                        <p className="text-slate-700">{eq.message}</p>
                        {eq.owner_reply && (
                          <div className="mt-2 rounded-lg bg-teal-50 p-2.5 text-teal-950">
                            <strong>Landlord Reply:</strong> {eq.owner_reply}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          }
        />

        <Route
          path="area-intelligence"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="h-6 w-6 text-teal-600" /> Area Intelligence & Neighborhood Map
                </h1>
                <p className="text-sm text-slate-500">
                  Inspect nearby colleges, hospitals, transit stations, restaurants, and AI locality summaries.
                </p>
              </div>
              <AreaIntelligenceWorkspace />
            </div>
          }
        />

        <Route
          path="saved"
          element={
            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Heart className="h-5 w-5 text-rose-500 fill-rose-500" /> Saved Properties ({savedItems.length})
                </h2>
                <Link
                  to="/search"
                  className="rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  Browse More Properties
                </Link>
              </div>
              {savedItems.length === 0 ? (
                <EmptyState
                  title="No saved properties yet"
                  description="Click the heart icon on any property card to bookmark it here for quick comparison."
                />
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {savedItems.map((prop) => (
                    <PropertyCard key={prop.id} property={prop} />
                  ))}
                </div>
              )}
            </section>
          }
        />

        <Route
          path="bookings"
          element={
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <CalendarCheck className="h-6 w-6 text-teal-600" /> My Booked Rooms ({bookings.length})
                  </h1>
                  <p className="text-sm text-slate-500">
                    Track your requested, confirmed, and completed room bookings, payment schedules, and rental agreements.
                  </p>
                </div>
                <Link
                  to="/search"
                  className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  Book Another Room
                </Link>
              </div>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                {bookingActionMsg && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs font-semibold text-teal-900">
                    {bookingActionMsg}
                  </div>
                )}
                {bookingActionErr && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                    {bookingActionErr}
                  </div>
                )}
                {bookings.length === 0 ? (
                  <EmptyState
                    title="No booked rooms yet"
                    description="Open any property listing, select your Check-in, Check-out, and Guests, then submit a booking request."
                  />
                ) : (
                  <div className="space-y-3">
                    {bookings.map((b: any) => {
                      const days =
                        b.duration_days ??
                        Math.max(
                          1,
                          Math.round(
                            (new Date(b.end_date).getTime() - new Date(b.start_date).getTime()) /
                              86400000
                          )
                        );
                      return (
                        <div key={b.id} className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 text-xs space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <Link to={`/properties/${b.property_id}`} className="font-bold text-sm text-slate-900 hover:text-teal-700">
                                  {b.property_title}
                                </Link>
                                {b.property_type && (
                                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-teal-700 border border-teal-100">
                                    {b.property_type}
                                  </span>
                                )}
                              </div>
                              {(b.property_locality || b.property_city) && (
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {b.property_locality}, {b.property_city}
                                  {b.owner_name ? ` • Property Manager: ${b.owner_name}` : ''}
                                </p>
                              )}
                            </div>
                            <span
                              className={`rounded-full border px-3 py-1 font-bold uppercase ${
                                b.status === 'confirmed' || b.status === 'active'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : b.status === 'pending'
                                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                                    : b.status === 'cancelled'
                                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                                      : 'border-slate-200 bg-white text-slate-700'
                              }`}
                            >
                              {b.status === 'pending'
                                ? 'Pending'
                                : b.status === 'confirmed'
                                  ? 'Accepted'
                                  : b.status === 'active'
                                    ? 'Accepted • Active Stay'
                                    : b.status === 'completed'
                                      ? 'Stay Completed'
                                      : 'Rejected'}
                            </span>
                          </div>

                          {(b.status === 'confirmed' || b.status === 'active') && (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-medium text-emerald-900">
                              Accepted by <strong>{b.owner_name || 'Landlord'}</strong> — You are approved to stay in this booked room ({b.start_date} → {b.end_date}).
                            </div>
                          )}
                          {b.status === 'cancelled' && (
                            <div className="rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-[11px] font-medium text-rose-800">
                              Rejected by <strong>{b.owner_name || 'Landlord'}</strong> — This booking request was declined.
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 rounded-xl border border-slate-200/70 bg-white p-3">
                            <div>
                              <p className="text-[10px] font-semibold uppercase text-slate-400">Booked Person</p>
                              <p className="font-bold text-slate-900 mt-0.5">{b.tenant_name || user?.name}</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase text-slate-400">Booking Date &amp; Stay</p>
                              <p className="font-bold text-slate-900 mt-0.5">
                                {days} Day{days > 1 ? 's' : ''} ({b.booked_date || String(b.created_at || b.start_date).slice(0, 10)})
                              </p>
                              <p className="text-[10px] text-slate-500">{b.start_date} → {b.end_date}</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase text-slate-400">Members</p>
                              <p className="font-bold text-slate-900 mt-0.5">
                                {b.guests_count || 1} Member{(b.guests_count || 1) > 1 ? 's' : ''}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase text-slate-400">Total Quoted</p>
                              <p className="font-extrabold text-teal-700 mt-0.5">
                                {formatCurrency(b.quoted_price)}
                              </p>
                              <p className="text-[10px] text-slate-500 uppercase">{b.billing_period}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {b.status !== 'completed' && b.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    editingBookingId === b.id
                                      ? setEditingBookingId(null)
                                      : startEditBooking(b)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 font-semibold text-teal-800 hover:bg-teal-100"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  {editingBookingId === b.id ? 'Close Editor' : 'Change Booking'}
                                </button>
                              )}

                              {confirmDeleteBookingId === b.id ? (
                                <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1">
                                  <span className="font-semibold text-rose-800">Delete booking?</span>
                                  <button
                                    type="button"
                                    disabled={deleteBookingMutation.isPending}
                                    onClick={() => deleteBookingMutation.mutate(b.id)}
                                    className="rounded-md bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                  >
                                    {deleteBookingMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBookingId(null)}
                                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteBookingId(b.id);
                                    setEditingBookingId(null);
                                    setBookingActionErr('');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Delete Booking
                                </button>
                              )}
                            </div>

                            <Link
                              to={`/properties/${b.property_id}`}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              View Room Details →
                            </Link>
                          </div>

                          {editingBookingId === b.id && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                updateBookingMutation.mutate({
                                  id: b.id,
                                  payload: {
                                    start_date: editBookingForm.start_date,
                                    end_date: editBookingForm.end_date,
                                    billing_period: editBookingForm.billing_period,
                                    guests_count: Number(editBookingForm.guests_count),
                                  },
                                });
                              }}
                              className="rounded-xl border border-teal-200 bg-white p-4 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-bold text-slate-900">
                                  Modify Booking #{b.id} — {b.property_title}
                                </p>
                                {b.status === 'confirmed' && (
                                  <span className="text-[11px] text-amber-700 font-medium">
                                    Changing an accepted booking returns it to Pending for landlord re-approval.
                                  </span>
                                )}
                              </div>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Check-in
                                  </label>
                                  <input
                                    type="date"
                                    required
                                    value={editBookingForm.start_date}
                                    onChange={(e) =>
                                      setEditBookingForm({ ...editBookingForm, start_date: e.target.value })
                                    }
                                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Check-out
                                  </label>
                                  <input
                                    type="date"
                                    required
                                    value={editBookingForm.end_date}
                                    onChange={(e) =>
                                      setEditBookingForm({ ...editBookingForm, end_date: e.target.value })
                                    }
                                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Members (max {b.property_capacity || 10})
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={b.property_capacity || 10}
                                    required
                                    value={editBookingForm.guests_count}
                                    onChange={(e) =>
                                      setEditBookingForm({
                                        ...editBookingForm,
                                        guests_count: Math.max(
                                          1,
                                          Math.min(b.property_capacity || 10, Number(e.target.value) || 1)
                                        ),
                                      })
                                    }
                                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Billing Plan
                                  </label>
                                  <select
                                    value={editBookingForm.billing_period}
                                    onChange={(e) =>
                                      setEditBookingForm({ ...editBookingForm, billing_period: e.target.value })
                                    }
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    {(b.available_billing_periods && b.available_billing_periods.length > 0
                                      ? b.available_billing_periods
                                      : ['monthly', 'weekly', 'nightly']
                                    ).map((bp: string) => (
                                      <option key={bp} value={bp}>
                                        {bp}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="submit"
                                  disabled={updateBookingMutation.isPending}
                                  className="rounded-lg bg-teal-600 px-4 py-1.5 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                                >
                                  {updateBookingMutation.isPending ? 'Saving...' : 'Save Booking Changes'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBookingId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <CreditCard className="h-5 w-5 text-teal-600" /> Payment Schedules &amp; Recurring Bills ({payments.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        if (!billForm.property_id && availableProps[0]) {
                          setBillForm((prev) => ({ ...prev, property_id: String(availableProps[0].id) }));
                        }
                        setShowAddBill((s) => !s);
                      }}
                      className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      {showAddBill ? 'Close' : '+ Track Recurring Bill'}
                    </button>
                  </div>

                  {showAddBill && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        addBillMutation.mutate();
                      }}
                      className="rounded-xl border border-teal-100 bg-teal-50/40 p-3.5 text-xs space-y-2.5"
                    >
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Property</label>
                          <select
                            required
                            value={billForm.property_id}
                            onChange={(e) => setBillForm({ ...billForm, property_id: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                          >
                            <option value="">Select property...</option>
                            {availableProps.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Bill Type</label>
                          <select
                            value={billForm.charge_type}
                            onChange={(e) =>
                              setBillForm({
                                ...billForm,
                                charge_type: e.target.value as 'rent' | 'electricity' | 'water' | 'maintenance' | 'other',
                              })
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                          >
                            <option value="rent">Rent</option>
                            <option value="electricity">Electricity</option>
                            <option value="water">Water</option>
                            <option value="maintenance">Maintenance</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Amount (INR)</label>
                          <input
                            type="number"
                            required
                            min={1}
                            value={billForm.amount}
                            onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })}
                            placeholder="e.g. 1200"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
                          <input
                            type="date"
                            required
                            value={billForm.due_date}
                            onChange={(e) => setBillForm({ ...billForm, due_date: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={addBillMutation.isPending}
                        className="rounded-lg bg-teal-600 px-3.5 py-1.5 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        {addBillMutation.isPending ? 'Saving...' : 'Save Recurring Bill'}
                      </button>
                    </form>
                  )}

                  {payments.length === 0 ? (
                    <EmptyState title="No scheduled payments" description="Upcoming rent, electricity, water, and maintenance bills appear here when a booking is confirmed." />
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {payments.map((p: any) => (
                        <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
                          <div>
                            <p className="font-bold capitalize text-slate-900">
                              {p.charge_type} {p.property_title ? `• ${p.property_title}` : ''}
                            </p>
                            <p className="text-slate-500">
                              Due {p.due_date}
                              {typeof p.days_until_due === 'number' && p.status !== 'paid'
                                ? p.days_until_due < 0
                                  ? ` (${Math.abs(p.days_until_due)}d overdue)`
                                  : p.days_until_due === 0
                                    ? ' (Due today)'
                                    : ` (in ${p.days_until_due}d)`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <div className="text-right">
                              <p className="font-bold text-slate-900">{formatCurrency(p.amount, p.currency)}</p>
                              <p
                                className={`uppercase text-[10px] font-bold ${
                                  p.status === 'paid'
                                    ? 'text-emerald-700'
                                    : p.status === 'overdue'
                                      ? 'text-rose-700'
                                      : 'text-teal-700'
                                }`}
                              >
                                {p.status}
                              </p>
                            </div>
                            {p.status !== 'paid' && (
                              <button
                                type="button"
                                disabled={markBillPaidMutation.isPending}
                                onClick={() => markBillPaidMutation.mutate(p.id)}
                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                Mark Paid
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
                    <FileText className="h-5 w-5 text-teal-600" /> Rental Agreements ({agreements.length})
                  </h2>
                  {agreements.length === 0 ? (
                    <EmptyState title="No active agreements" description="Rental agreements are generated when stays are confirmed." />
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {agreements.map((a: any) => (
                        <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3">
                          <div>
                            <p className="font-bold text-slate-900">Property #{a.property_id}</p>
                            <p className="text-slate-500">{a.start_date} → {a.expiry_date}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-slate-900">{formatCurrency(a.monthly_rent)}/mo</p>
                            <p className="uppercase text-[10px] font-bold text-emerald-700">{a.status}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          }
        />

        <Route
          path="maintenance"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="h-6 w-6 text-teal-600" /> Maintenance & Complaint Tracking
                </h1>
                <p className="text-sm text-slate-500">
                  Submit repair requests, inspect AI triage priority, and monitor resolution progress.
                </p>
              </div>
              <MaintenanceWorkspace />
            </div>
          }
        />

        <Route
          path="feedback"
          element={
            <div className="space-y-6">
              {reviewMsg && (
                <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs font-semibold text-teal-900">
                  {reviewMsg}
                </div>
              )}

              {/* Preference-Based Feedback & Rating Form */}
              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-teal-600" /> Give Property Feedback & Rating (Based on Your Preferences)
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Rate any saved or verified property against your location, budget, property type, and amenity preferences.
                    </p>
                  </div>
                  <Link
                    to="/dashboard/tenant/profile"
                    className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                  >
                    Edit Preferences
                  </Link>
                </div>

                <div className="rounded-xl border border-teal-100 bg-teal-50/40 p-4 text-xs">
                  <p className="font-bold text-slate-900 mb-1.5">Your Active Preferences Snapshot</p>
                  {savedPrefs &&
                  (savedPrefs.preferred_location ||
                    savedPrefs.budget_max ||
                    (savedPrefs.preferred_types?.length || 0) > 0 ||
                    (savedPrefs.preferred_amenities?.length || 0) > 0) ? (
                    <div className="flex flex-wrap gap-2 text-slate-800">
                      {savedPrefs.preferred_location && (
                        <span className="rounded-full bg-white px-2.5 py-1 font-medium border border-teal-100">
                          Location: {savedPrefs.preferred_location}
                        </span>
                      )}
                      {savedPrefs.budget_max && (
                        <span className="rounded-full bg-white px-2.5 py-1 font-medium border border-teal-100">
                          Budget Max: {formatCurrency(savedPrefs.budget_max)}
                        </span>
                      )}
                      {(savedPrefs.preferred_types || []).length > 0 && (
                        <span className="rounded-full bg-white px-2.5 py-1 font-medium border border-teal-100 capitalize">
                          Types: {(savedPrefs.preferred_types || []).join(', ')}
                        </span>
                      )}
                      {(savedPrefs.preferred_amenities || []).length > 0 && (
                        <span className="rounded-full bg-white px-2.5 py-1 font-medium border border-teal-100">
                          Amenities: {(savedPrefs.preferred_amenities || []).join(', ')}
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-slate-600">
                      No preferences saved yet — your ratings still work, or click <strong>Edit Preferences</strong> to personalize them.
                    </p>
                  )}
                </div>

                {availableProps.length === 0 ? (
                  <EmptyState title="No published properties available" description="Properties will appear here once published." />
                ) : (
                  <div className="space-y-4">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-semibold text-slate-700">Select Property to Rate</label>
                        {(() => {
                          const chosen = availableProps.find((p) => p.id === Number(selectedPropertyId));
                          if (!chosen?.owner_name) return null;
                          return (
                            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 border border-teal-100">
                              Property Manager: {chosen.owner_name}
                            </span>
                          );
                        })()}
                      </div>
                      <select
                        value={selectedPropertyId}
                        onChange={(e) => setSelectedPropertyId(e.target.value ? Number(e.target.value) : '')}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                      >
                        {savedItems.length > 0 && (
                          <optgroup label="Your Saved Properties">
                            {savedItems.map((p) => (
                              <option key={`saved-${p.id}`} value={p.id}>
                                ★ {p.title} ({p.property_type.toUpperCase()} • {p.locality}, {p.city}){p.owner_name ? ` — Manager: ${p.owner_name}` : ''}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="Verified Properties">
                          {catalogProps
                            .filter((p) => !savedItems.some((s) => s.id === p.id))
                            .map((p) => (
                              <option key={`cat-${p.id}`} value={p.id}>
                                {p.title} ({p.property_type.toUpperCase()} • {p.locality}, {p.city}){p.owner_name ? ` — Manager: ${p.owner_name}` : ''}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-700 mb-2">Which preferences matched your expectations?</p>
                      <div className="flex flex-wrap gap-2">
                        {dynamicTagOptions.map((tag) => {
                          const active = prefReviewForm.preference_tags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => togglePrefTag(tag)}
                              className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                                active
                                  ? 'border-teal-600 bg-teal-600 text-white'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300'
                              }`}
                            >
                              {tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8 text-xs">
                      {(
                        [
                          ['cleanliness', 'Cleanliness'],
                          ['maintenance', 'Maintenance'],
                          ['amenities', 'Amenities'],
                          ['communication', 'Communication'],
                          ['location', 'Location'],
                          ['preference_fit', 'Preference Fit'],
                          ['manager_rating', 'Property Manager'],
                          ['overall_rating', 'Overall Rating'],
                        ] as const
                      ).map(([field, label]) => (
                        <div key={field} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                          <label className="block font-semibold text-slate-700 mb-1">{label}</label>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            step={0.5}
                            value={prefReviewForm[field]}
                            onChange={(e) =>
                              setPrefReviewForm({
                                ...prefReviewForm,
                                [field]: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Property Feedback (minimum 10 characters)
                        </label>
                        <textarea
                          rows={3}
                          placeholder="Share how well this property fits your budget, location, amenities, and expectations..."
                          value={prefReviewForm.review_text}
                          onChange={(e) => setPrefReviewForm({ ...prefReviewForm, review_text: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 p-3 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Property Manager Feedback (optional)
                        </label>
                        <textarea
                          rows={3}
                          placeholder="Rate responsiveness, handover, communication, and support from the landlord/property manager..."
                          value={prefReviewForm.manager_feedback}
                          onChange={(e) => setPrefReviewForm({ ...prefReviewForm, manager_feedback: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 p-3 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => prefReviewMutation.mutate()}
                        disabled={!selectedPropertyId || prefReviewForm.review_text.trim().length < 10 || prefReviewMutation.isPending}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        <Star className="h-3.5 w-3.5" />
                        {prefReviewMutation.isPending ? 'Publishing...' : 'Publish Feedback & Rating'}
                      </button>
                      <span className="text-[11px] text-slate-500">
                        Your preference-based feedback updates this property&apos;s rating immediately.
                      </span>
                    </div>
                  </div>
                )}
              </section>

              {/* My Submitted Feedback & Ratings */}
              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
                  <Star className="h-5 w-5 text-amber-500" /> My Submitted Feedback & Ratings ({myReviews.length})
                </h2>
                {myReviews.length === 0 ? (
                  <EmptyState
                    title="No feedback submitted yet"
                    description="Use the form above to rate any saved or verified property based on your preferences."
                  />
                ) : (
                  <div className="space-y-3">
                    {myReviews.map((rev) => (
                      <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <Link to={`/properties/${rev.property_id}`} className="font-bold text-sm text-slate-900 hover:text-teal-700">
                              {rev.property_title || `Property #${rev.property_id}`}
                            </Link>
                            {rev.property_locality && (
                              <p className="text-[11px] text-slate-500">
                                {rev.property_locality}, {rev.property_city}
                                {rev.owner_name ? ` • Manager: ${rev.owner_name}` : ''}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {rev.preference_fit != null && (
                              <span className="rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-700 border border-teal-100">
                                Preference Fit: {rev.preference_fit.toFixed(1)} / 5
                              </span>
                            )}
                            {rev.manager_rating != null && (
                              <span className="rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-700 border border-sky-100">
                                Manager: {rev.manager_rating.toFixed(1)} / 5
                              </span>
                            )}
                            <span className="rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-700 border border-amber-200">
                              Overall: {rev.overall_rating.toFixed(1)} / 5
                            </span>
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
                            <strong>Manager Feedback ({rev.owner_name || 'Property Manager'}):</strong> {rev.manager_feedback}
                          </p>
                        )}
                        {rev.dimensions && (
                          <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                            <span>Cleanliness: <strong>{rev.dimensions.cleanliness}</strong></span>
                            <span>Maintenance: <strong>{rev.dimensions.maintenance}</strong></span>
                            <span>Amenities: <strong>{rev.dimensions.amenities}</strong></span>
                            <span>Communication: <strong>{rev.dimensions.communication}</strong></span>
                            <span>Location: <strong>{rev.dimensions.location}</strong></span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* My Bookings, Payment Schedules & Agreements */}
              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CalendarCheck className="h-5 w-5 text-teal-600" /> My Bookings ({bookings.length})
                </h2>
                {bookings.length === 0 ? (
                  <EmptyState title="No bookings yet" description="Explore verified listings or run an AI match to book your stay." />
                ) : (
                  <div className="space-y-3">
                    {bookings.map((b: any) => (
                      <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs">
                        <div>
                          <Link to={`/properties/${b.property_id}`} className="font-bold text-sm text-slate-900 hover:text-teal-700">
                            {b.property_title}
                          </Link>
                          <p className="text-slate-500">
                            {b.start_date} → {b.end_date} • {formatCurrency(b.quoted_price)} / {b.billing_period}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-white px-2.5 py-1 font-bold uppercase text-slate-700 border border-slate-200">
                            {b.status}
                          </span>
                          {b.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => setReviewBookingId({ bookingId: b.id, propertyId: b.property_id })}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-white hover:bg-amber-600"
                            >
                              <Star className="h-3.5 w-3.5" /> Leave Stay Review
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {reviewBookingId && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">Submit Verified Move-Out Review (Booking #{reviewBookingId.bookingId})</h3>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 text-xs">
                      {(['cleanliness', 'maintenance', 'amenities', 'communication', 'location', 'overall_rating'] as const).map((field) => (
                        <div key={field}>
                          <label className="block capitalize font-semibold text-slate-700 mb-1">{field.replace('_', ' ')}</label>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            step={0.5}
                            value={reviewForm[field]}
                            onChange={(e) => setReviewForm({ ...reviewForm, [field]: Number(e.target.value) })}
                            className="w-full rounded-lg border border-slate-300 px-2 py-1"
                          />
                        </div>
                      ))}
                    </div>
                    <textarea
                      rows={3}
                      placeholder="Share honest feedback about maintenance, cleanliness, and locality..."
                      value={reviewForm.review_text}
                      onChange={(e) => setReviewForm({ ...reviewForm, review_text: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => reviewMutation.mutate()}
                        disabled={reviewForm.review_text.length < 10 || reviewMutation.isPending}
                        className="rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        Publish Verified Review
                      </button>
                      <button type="button" onClick={() => setReviewBookingId(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
                    <CreditCard className="h-5 w-5 text-teal-600" /> Payment Schedules ({payments.length})
                  </h2>
                  {payments.length === 0 ? (
                    <EmptyState title="No scheduled payments" description="Upcoming rent, utility, and maintenance bills appear here." />
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {payments.map((p: any) => (
                        <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3">
                          <div>
                            <p className="font-bold capitalize text-slate-900">{p.charge_type}</p>
                            <p className="text-slate-500">Due {p.due_date}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-slate-900">{formatCurrency(p.amount, p.currency)}</p>
                            <p className="uppercase text-[10px] font-bold text-teal-700">{p.status}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
                    <FileText className="h-5 w-5 text-teal-600" /> Rental Agreements ({agreements.length})
                  </h2>
                  {agreements.length === 0 ? (
                    <EmptyState title="No active agreements" description="Rental agreements are generated when stays are confirmed." />
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {agreements.map((a: any) => (
                        <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3">
                          <div>
                            <p className="font-bold text-slate-900">Property #{a.property_id}</p>
                            <p className="text-slate-500">{a.start_date} → {a.expiry_date}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-slate-900">{formatCurrency(a.monthly_rent)}/mo</p>
                            <p className="uppercase text-[10px] font-bold text-emerald-700">{a.status}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          }
        />

        <Route path="alerts" element={<NotificationsPage embedded />} />
        <Route path="*" element={<Navigate to="/dashboard/tenant" replace />} />
      </Routes>
    </TenantDashboardShell>
  );
}
