import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  CalendarCheck,
  CopyPlus,
  ImagePlus,
  LayoutDashboard,
  MessageSquare,
  MessageSquareQuote,
  Pencil,
  Plus,
  PlusSquare,
  Send,
  Sparkles,
  Star,
  Trash2,
  User,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { useAuth } from '../app/AuthContext';
import { EmptyState, LoadingState } from '../components/common/StateViews';
import { RentMatchMenuItem, RentMatchShell } from '../components/dashboard/RentMatchShell';
import { MaintenanceWorkspace } from './MaintenancePage';
import { NotificationsPage } from './NotificationsPage';
import { LandlordProfileEditor } from './ProfilePage';
import { Property, ReviewItem } from '../types';
import { formatCurrency, resolveImageUrl } from '../utils/format';
import { emitBookingSync, subscribeBookingSync } from '../utils/bookingSync';

const EMPTY_FORM = {
  title: '',
  description: '',
  property_type: 'pg',
  address: '',
  city: 'Bengaluru',
  locality: '',
  latitude: 12.9352,
  longitude: 77.6245,
  capacity: 2,
  bedrooms: 1,
  bathrooms: 1,
  amount: 15000,
  billing_period: 'monthly',
  deposit_amount: 15000,
  utility_charges: 500,
  amenities: 'Wi-Fi, Power Backup, Laundry',
  imageUrl: '',
};

export function LandlordDashboardPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const searchFilter = (searchParams.get('q') || '').trim().toLowerCase();

  const [addMode, setAddMode] = useState<'new' | 'existing'>('new');
  const [editingPropertyId, setEditingPropertyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadingPropId, setUploadingPropId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [replyMap, setReplyMap] = useState<Record<number, string>>({});
  const [reviewReplyMap, setReviewReplyMap] = useState<Record<number, string>>({});
  const [alertTargetBookingId, setAlertTargetBookingId] = useState<number | null>(null);
  const [alertTargetPropertyId, setAlertTargetPropertyId] = useState<number | null>(null);
  const [alertTenantId, setAlertTenantId] = useState<string>('');
  const [alertMessage, setAlertMessage] = useState('');
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const myPropsQ = useQuery({
    queryKey: ['my-properties'],
    queryFn: () => rentalApi.listProperties({ mine: true }),
  });
  const existingCatalogQ = useQuery({
    queryKey: ['catalog-properties-for-import'],
    queryFn: () => rentalApi.listProperties({ page_size: 100 }),
  });
  const bookingsQ = useQuery({
    queryKey: ['landlord-bookings', user?.id],
    queryFn: rentalApi.listBookings,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 3000,
  });
  const enquiriesQ = useQuery({ queryKey: ['landlord-enquiries', user?.id], queryFn: rentalApi.listEnquiries });
  const alertsQ = useQuery({
    queryKey: ['landlord-notifications', user?.id],
    queryFn: rentalApi.listNotifications,
    refetchOnMount: 'always',
    refetchInterval: 3000,
  });
  const myProfileQ = useQuery({
    queryKey: ['my-profile', user?.id],
    queryFn: rentalApi.getMyProfile,
  });
  const tenantsQ = useQuery({
    queryKey: ['landlord-tenant-contacts'],
    queryFn: rentalApi.listTenantContacts,
  });

  useEffect(() => {
    return subscribeBookingSync(() => {
      qc.invalidateQueries({ queryKey: ['landlord-bookings'] });
      qc.invalidateQueries({ queryKey: ['landlord-notifications'] });
    });
  }, [qc]);
  const ticketsQ = useQuery({ queryKey: ['landlord-tickets-summary'], queryFn: () => rentalApi.listTickets() });

  const props = myPropsQ.data?.items || [];
  const ownedReviewsQ = useQuery({
    queryKey: ['manager-reviews'],
    queryFn: rentalApi.listManagerReviews,
    refetchOnMount: 'always',
  });

  const buildPayload = (includeAvailability: boolean) => ({
    title: form.title,
    description: form.description,
    property_type: form.property_type,
    address: form.address,
    city: form.city,
    locality: form.locality,
    latitude: Number(form.latitude),
    longitude: Number(form.longitude),
    capacity: Number(form.capacity),
    bedrooms: Number(form.bedrooms),
    bathrooms: Number(form.bathrooms),
    amenities: form.amenities.split(',').map((s) => s.trim()).filter(Boolean),
    prices: [
      {
        amount: Number(form.amount),
        currency: 'INR',
        billing_period: form.billing_period,
        deposit_amount: Number(form.deposit_amount),
        utility_charges: Number(form.utility_charges),
      },
    ],
    ...(includeAvailability
      ? {
          availability_periods: [
            {
              start_date: new Date().toISOString().slice(0, 10),
              end_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
              availability_status: 'available',
            },
          ],
          image_urls: form.imageUrl.trim() ? [form.imageUrl.trim()] : [],
        }
      : {}),
  });

  const uploadFilesForProperty = async (propertyId: number, files: File[]) => {
    for (const file of files) {
      await rentalApi.uploadPropertyImage(propertyId, file);
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const created = await rentalApi.createProperty(buildPayload(true));
      if (selectedFiles.length > 0) {
        await uploadFilesForProperty(created.id, selectedFiles);
      }
      return created;
    },
    onSuccess: () => {
      setErrorMsg('');
      setFeedback('Draft property created with images! Submit it for Admin review when ready.');
      setForm({ ...EMPTY_FORM });
      setSelectedFiles([]);
      qc.invalidateQueries({ queryKey: ['my-properties'] });
      navigate('/dashboard/landlord/properties');
    },
    onError: (err: any) => {
      setFeedback('');
      setErrorMsg(err.response?.data?.detail || 'Failed to create listing.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      const updated = await rentalApi.updateProperty(editingPropertyId!, buildPayload(false));
      if (selectedFiles.length > 0) {
        await uploadFilesForProperty(editingPropertyId!, selectedFiles);
      }
      return updated;
    },
    onSuccess: () => {
      setErrorMsg('');
      setFeedback('Property details updated successfully!');
      setEditingPropertyId(null);
      setForm({ ...EMPTY_FORM });
      setSelectedFiles([]);
      qc.invalidateQueries({ queryKey: ['my-properties'] });
      navigate('/dashboard/landlord/properties');
    },
    onError: (err: any) => {
      setFeedback('');
      setErrorMsg(err.response?.data?.detail || 'Failed to update listing.');
    },
  });

  const cloneExistingMutation = useMutation({
    mutationFn: (template: Property) => {
      const price = template.prices[0];
      return rentalApi.createProperty({
        title: `${template.title} (My Listing)`,
        description: template.description,
        property_type: template.property_type,
        address: template.address,
        city: template.city,
        locality: template.locality,
        latitude: template.latitude,
        longitude: template.longitude,
        capacity: template.capacity,
        bedrooms: template.bedrooms,
        bathrooms: template.bathrooms,
        house_rules: template.house_rules,
        lifestyle_tags: template.lifestyle_tags,
        amenities: template.amenities,
        prices: [
          {
            amount: price?.amount ?? 15000,
            currency: price?.currency ?? 'INR',
            billing_period: price?.billing_period ?? 'monthly',
            deposit_amount: price?.deposit_amount ?? 0,
            tax_percent: price?.tax_percent ?? 0,
            utility_charges: price?.utility_charges ?? 0,
            mandatory_charges: price?.mandatory_charges ?? 0,
            charge_notes: price?.charge_notes ?? undefined,
          },
        ],
        availability_periods: [
          {
            start_date: new Date().toISOString().slice(0, 10),
            end_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
            availability_status: 'available',
          },
        ],
        image_urls: template.images.map((img) => img.url),
      });
    },
    onSuccess: (created) => {
      setErrorMsg('');
      setFeedback(`Added "${created.title}" to My Properties! You can edit or submit it for review.`);
      qc.invalidateQueries({ queryKey: ['my-properties'] });
      navigate('/dashboard/landlord/properties');
    },
    onError: (err: any) => {
      setFeedback('');
      setErrorMsg(err.response?.data?.detail || 'Failed to add existing property.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => rentalApi.deleteProperty(id),
    onSuccess: () => {
      setErrorMsg('');
      setFeedback('Property listing deleted.');
      setConfirmDeleteId(null);
      qc.invalidateQueries({ queryKey: ['my-properties'] });
    },
    onError: (err: any) => {
      setFeedback('');
      setErrorMsg(err.response?.data?.detail || 'Failed to delete listing.');
    },
  });

  const deleteImageMutation = useMutation({
    mutationFn: ({ propertyId, imageId }: { propertyId: number; imageId: number }) =>
      rentalApi.deletePropertyImage(propertyId, imageId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-properties'] });
    },
  });

  const handleQuickImageUpload = async (propertyId: number, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingPropId(propertyId);
    setErrorMsg('');
    try {
      await uploadFilesForProperty(propertyId, Array.from(files));
      setFeedback('Property photo(s) uploaded!');
      qc.invalidateQueries({ queryKey: ['my-properties'] });
    } catch (err: any) {
      setErrorMsg(err.response?.data?.detail || 'Image upload failed (JPG/PNG/WEBP, max 5MB).');
    } finally {
      setUploadingPropId(null);
    }
  };

  const submitReviewMutation = useMutation({
    mutationFn: (id: number) => rentalApi.submitPropertyForReview(id),
    onSuccess: (res: any) => {
      setErrorMsg('');
      setFeedback(
        `Submitted for Admin review! Listing Quality Assistant score: ${res.quality_report.quality_score}/100.`
      );
      qc.invalidateQueries({ queryKey: ['my-properties'] });
    },
  });

  const bookingStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      rentalApi.updateBookingStatus(id, status),
    onSuccess: (_, vars) => {
      setErrorMsg('');
      const msgMap: Record<string, string> = {
        confirmed: 'Booking accepted! Tenant notified and stay confirmed in My Bookings.',
        active: 'Tenant stay marked as active!',
        completed: 'Stay marked as completed.',
        cancelled: 'Booking request rejected and tenant notified.',
      };
      setFeedback(msgMap[vars.status] || 'Booking status updated.');
      qc.invalidateQueries({ queryKey: ['landlord-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-properties'] });
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-agreements'] });
      qc.invalidateQueries({ queryKey: ['my-payments'] });
      qc.invalidateQueries({ queryKey: ['landlord-notifications'] });
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
      emitBookingSync(vars.status);
    },
    onError: (err: any) => {
      setFeedback('');
      setErrorMsg(err.response?.data?.detail || 'Could not update booking status.');
    },
  });

  const sendTenantAlertMutation = useMutation({
    mutationFn: (payload: {
      property_id: number;
      tenant_id?: number;
      booking_id?: number;
      title?: string;
      message: string;
    }) => rentalApi.sendTenantAlert(payload),
    onSuccess: (res: any) => {
      setErrorMsg('');
      setFeedback(`Alert sent to ${res.tenant_name} for "${res.property_title}".`);
      setAlertTargetBookingId(null);
      setAlertTargetPropertyId(null);
      setAlertMessage('');
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['landlord-notifications'] });
      emitBookingSync('alert');
    },
    onError: (err: any) => {
      setFeedback('');
      setErrorMsg(err.response?.data?.detail || 'Could not send alert message to tenant.');
    },
  });

  const replyMutation = useMutation({
    mutationFn: ({ id, text }: { id: number; text: string }) => rentalApi.replyEnquiry(id, text),
    onSuccess: () => {
      setFeedback('Reply sent to tenant!');
      qc.invalidateQueries({ queryKey: ['landlord-enquiries'] });
    },
  });

  const respondReviewMutation = useMutation({
    mutationFn: ({ reviewId, text }: { reviewId: number; text: string }) =>
      rentalApi.respondToReview(reviewId, text),
    onSuccess: (_, vars) => {
      setFeedback('Owner response published!');
      setReviewReplyMap((prev) => ({ ...prev, [vars.reviewId]: '' }));
      qc.invalidateQueries({ queryKey: ['manager-reviews'] });
      qc.invalidateQueries({ queryKey: ['admin-all-reviews'] });
    },
    onError: (err: any) => {
      setErrorMsg(err.response?.data?.detail || 'Could not post response.');
    },
  });

  const prefillFromExisting = (prop: Property) => {
    const primaryPrice = prop.prices[0];
    setEditingPropertyId(null);
    setAddMode('new');
    setForm({
      title: prop.title,
      description: prop.description,
      property_type: prop.property_type,
      address: prop.address,
      city: prop.city,
      locality: prop.locality,
      latitude: prop.latitude,
      longitude: prop.longitude,
      capacity: prop.capacity,
      bedrooms: prop.bedrooms,
      bathrooms: prop.bathrooms,
      amount: primaryPrice?.amount ?? 15000,
      billing_period: primaryPrice?.billing_period ?? 'monthly',
      deposit_amount: primaryPrice?.deposit_amount ?? 0,
      utility_charges: primaryPrice?.utility_charges ?? 0,
      amenities: prop.amenities.join(', '),
      imageUrl: prop.images[0]?.url || '',
    });
    setSelectedFiles([]);
    setErrorMsg('');
    navigate('/dashboard/landlord/add-property');
  };

  const startEdit = (prop: Property) => {
    const primaryPrice = prop.prices[0];
    setEditingPropertyId(prop.id);
    setAddMode('new');
    setForm({
      title: prop.title,
      description: prop.description,
      property_type: prop.property_type,
      address: prop.address,
      city: prop.city,
      locality: prop.locality,
      latitude: prop.latitude,
      longitude: prop.longitude,
      capacity: prop.capacity,
      bedrooms: prop.bedrooms,
      bathrooms: prop.bathrooms,
      amount: primaryPrice?.amount ?? 15000,
      billing_period: primaryPrice?.billing_period ?? 'monthly',
      deposit_amount: primaryPrice?.deposit_amount ?? 0,
      utility_charges: primaryPrice?.utility_charges ?? 0,
      amenities: prop.amenities.join(', '),
      imageUrl: prop.images[0]?.url || '',
    });
    setSelectedFiles([]);
    setErrorMsg('');
    setFeedback('');
    navigate('/dashboard/landlord/add-property');
  };

  if (myPropsQ.isLoading) return <LoadingState message="Loading landlord dashboard..." />;

  const catalogProps = existingCatalogQ.data?.items || [];
  const bookings = bookingsQ.data?.items || [];
  const enquiries = enquiriesQ.data?.items || [];
  const unreadAlerts = alertsQ.data?.unread_count || 0;
  const tickets = ticketsQ.data?.items || [];
  const openTickets = tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
  const ownedReviews = ownedReviewsQ.data?.items || [];
  const managerRatedList = ownedReviews.filter((r) => r.manager_rating != null);
  const avgPropertyRating =
    ownedReviews.length > 0
      ? (ownedReviews.reduce((s, r) => s + r.overall_rating, 0) / ownedReviews.length).toFixed(1)
      : '—';
  const avgManagerRating =
    managerRatedList.length > 0
      ? (
          managerRatedList.reduce((s, r) => s + Number(r.manager_rating || 0), 0) /
          managerRatedList.length
        ).toFixed(1)
      : '—';
  const publishedCount = props.filter((p) => p.status === 'published').length;
  const filteredProps = searchFilter
    ? props.filter((p) =>
        `${p.title} ${p.city} ${p.locality} ${p.property_type}`.toLowerCase().includes(searchFilter)
      )
    : props;

  const firstName = user?.name?.split(' ')[0] || 'Landlord';

  const BOOKING_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
    pending: {
      label: 'Pending',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    confirmed: {
      label: 'Accepted',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    },
    active: {
      label: 'Accepted • Tenant Staying',
      badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    },
    completed: {
      label: 'Stay Completed',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    },
    cancelled: {
      label: 'Rejected',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    },
  };

  const publishedProps = props.filter((p) => p.status === 'published');

  const renderBookingEmptyState = () => (
    <div className="space-y-3">
      <EmptyState
        title="No booking requests yet"
        description="When tenants or guests book one of your published rooms, tenant details, property details, rent, booking date, and Accept / Reject buttons appear here automatically."
      />
      {publishedProps.length > 0 && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-teal-950 space-y-2">
          <p className="font-semibold">
            Your published listings ready to receive bookings ({publishedProps.length}) — Host: {user?.name}:
          </p>
          <div className="flex flex-wrap gap-2">
            {publishedProps.map((p) => (
              <Link
                key={p.id}
                to={`/properties/${p.id}`}
                className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 font-semibold text-teal-800 hover:bg-teal-100"
              >
                #{p.id} • {p.title} →
              </Link>
            ))}
          </div>
        </div>
      )}
      {props.some((p) => p.status === 'draft') && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          Tip: You currently have <strong>draft</strong> property listing(s) in{' '}
          <Link to="/dashboard/landlord/properties" className="font-bold underline">
            My Properties
          </Link>
          . Submit drafts for Admin approval so tenants can find and book them.
        </div>
      )}
    </div>
  );

  const renderBookingCard = (b: any) => {
    const days =
      b.duration_days ??
      Math.max(
        1,
        Math.round((new Date(b.end_date).getTime() - new Date(b.start_date).getTime()) / 86400000)
      );
    const members = b.guests_count || 1;
    const bookedDate = b.booked_date || (b.created_at ? String(b.created_at).slice(0, 10) : b.start_date);
    const statusMeta = BOOKING_STATUS_META[b.status] || {
      label: b.status,
      badgeClass: 'bg-white text-teal-700 border-teal-100',
    };
    return (
      <div key={b.id} className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 text-xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sm text-slate-900">{b.property_title}</span>
              {b.property_type && (
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-teal-700 border border-teal-100">
                  {b.property_type}
                </span>
              )}
            </div>
            {(b.property_locality || b.property_city || b.property_address) && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                {b.property_address ? `${b.property_address}, ` : ''}
                {b.property_locality}, {b.property_city}
              </p>
            )}
          </div>
          <span className={`rounded-full border px-3 py-1 font-bold uppercase ${statusMeta.badgeClass}`}>
            {statusMeta.label}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-xl border border-slate-200/70 bg-white p-3.5">
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-400">Tenant Details</p>
            <p className="font-bold text-slate-900 mt-0.5">{b.tenant_name}</p>
            {b.tenant_email && <p className="text-[10px] text-slate-500 truncate">{b.tenant_email}</p>}
            {b.tenant_phone && <p className="text-[10px] text-slate-500 truncate">{b.tenant_phone}</p>}
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-400">Booking Date &amp; Stay</p>
            <p className="font-bold text-slate-900 mt-0.5">Booked: {bookedDate}</p>
            <p className="text-[10px] text-slate-500">
              {b.start_date} → {b.end_date} ({days} Day{days > 1 ? 's' : ''})
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-400">Members</p>
            <p className="font-bold text-slate-900 mt-0.5">
              {members} Member{members > 1 ? 's' : ''}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-400">Rent / Total</p>
            <p className="font-extrabold text-teal-700 mt-0.5">{formatCurrency(b.quoted_price)}</p>
            <p className="text-[10px] text-slate-500 uppercase">{b.billing_period}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {b.status === 'pending' && (
            <>
              <button
                type="button"
                disabled={bookingStatusMutation.isPending}
                onClick={() => bookingStatusMutation.mutate({ id: b.id, status: 'confirmed' })}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Accept
              </button>
              <button
                type="button"
                disabled={bookingStatusMutation.isPending}
                onClick={() => bookingStatusMutation.mutate({ id: b.id, status: 'cancelled' })}
                className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                Reject
              </button>
            </>
          )}
          {b.status === 'confirmed' && (
            <button
              type="button"
              disabled={bookingStatusMutation.isPending}
              onClick={() => bookingStatusMutation.mutate({ id: b.id, status: 'active' })}
              className="rounded-lg bg-sky-600 px-3.5 py-1.5 font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              Check In / Start Tenant Stay
            </button>
          )}
          {(b.status === 'confirmed' || b.status === 'active') && (
            <button
              type="button"
              disabled={bookingStatusMutation.isPending}
              onClick={() => bookingStatusMutation.mutate({ id: b.id, status: 'completed' })}
              className="rounded-lg bg-teal-600 px-3.5 py-1.5 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              Mark Stay Completed
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (alertTargetBookingId === b.id) {
                setAlertTargetBookingId(null);
              } else {
                setAlertTargetPropertyId(null);
                setAlertTargetBookingId(b.id);
                setAlertMessage(
                  `Alert from Property Manager regarding ${b.property_title}: this property/room is currently booked (${b.start_date} to ${b.end_date}).`
                );
              }
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
          >
            <Bell className="h-3.5 w-3.5" />
            {alertTargetBookingId === b.id ? 'Close Alert Box' : 'Send Alert to Tenant'}
          </button>
        </div>

        {alertTargetBookingId === b.id && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendTenantAlertMutation.mutate({
                property_id: b.property_id,
                booking_id: b.id,
                tenant_id: b.tenant_id,
                title: `Property Manager Alert: ${b.property_title}`,
                message: alertMessage,
              });
            }}
            className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2"
          >
            <p className="font-semibold text-amber-950">
              Send Alert Notification to {b.tenant_name}
            </p>
            <textarea
              rows={2}
              required
              minLength={5}
              value={alertMessage}
              onChange={(e) => setAlertMessage(e.target.value)}
              placeholder="Write an alert message for the tenant..."
              className="w-full rounded-lg border border-amber-200 bg-white p-2 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={alertMessage.trim().length < 5 || sendTenantAlertMutation.isPending}
                className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {sendTenantAlertMutation.isPending ? 'Sending...' : 'Send Alert'}
              </button>
              <button
                type="button"
                onClick={() => setAlertTargetBookingId(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    );
  };

  const menuItems: RentMatchMenuItem[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard/landlord', end: true },
    { id: 'properties', label: 'My Properties', icon: Building2, to: '/dashboard/landlord/properties' },
    { id: 'add-property', label: 'Add Property', icon: PlusSquare, to: '/dashboard/landlord/add-property' },
    { id: 'matches', label: 'Booking Requests', icon: Users, to: '/dashboard/landlord/matches', badge: bookings.length },
    {
      id: 'negotiation',
      label: 'GenAI Negotiation',
      icon: Sparkles,
      to: '/dashboard/landlord/negotiation',
      tag: 'AI',
    },
    {
      id: 'maintenance',
      label: 'Maintenance Requests',
      icon: Wrench,
      to: '/dashboard/landlord/maintenance',
      badge: openTickets.length,
    },
    {
      id: 'feedback',
      label: 'Tenant Feedback and Ratings',
      icon: MessageSquareQuote,
      to: '/dashboard/landlord/feedback',
    },
    {
      id: 'alerts',
      label: 'Smart Alerts',
      icon: Bell,
      to: '/dashboard/landlord/alerts',
      badge: unreadAlerts,
    },
    { id: 'profile', label: 'Profile', icon: User, to: '/dashboard/landlord/profile' },
  ];

  return (
    <RentMatchShell
      roleSubtitle="Landlord Account"
      brandHomeTo="/dashboard/landlord"
      items={menuItems}
      alertsTo="/dashboard/landlord/alerts"
      profileTo="/dashboard/landlord/profile"
      alertsCount={unreadAlerts}
      avatarUrl={myProfileQ.data?.profile?.profile_photo}
      searchPlaceholder="Search properties, tenants or enquiries..."
      onSearchSubmit={(query) => {
        navigate(
          query
            ? `/dashboard/landlord/properties?q=${encodeURIComponent(query)}`
            : '/dashboard/landlord/properties'
        );
      }}
      sidebarCta={{
        title: 'Grow Your Rental Income',
        subtitle: 'Let AI help you price, fill and manage homes faster.',
        buttonLabel: 'Add New Property',
        to: '/dashboard/landlord/add-property',
      }}
    >
      {feedback && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs font-semibold text-teal-900">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}

      <Routes>
        <Route
          index
          element={
            <div className="space-y-6">
              {/* Hero Welcome Section matching Landlord Reference Mockup */}
              <section className="relative overflow-hidden rounded-3xl border border-cyan-100/90 bg-gradient-to-br from-[#F4FAFD] via-[#E8F6FA] to-[#CCFBF1]/80 px-7 py-14 sm:px-14 sm:py-20 shadow-xs">
                <div className="relative z-10 max-w-xl space-y-5">
                  <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900">
                    Welcome, {firstName} 👋
                  </h1>
                  <p className="text-sm sm:text-lg text-slate-600">
                    Here&apos;s an overview of your properties and tenant activity.
                  </p>
                  <div className="pt-1">
                    <Link
                      to="/dashboard/landlord/add-property"
                      onClick={() => {
                        setEditingPropertyId(null);
                        setAddMode('new');
                        setForm({ ...EMPTY_FORM });
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-teal-500 px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-teal-600/20 transition hover:from-teal-700 hover:to-teal-600"
                    >
                      Add New Property <Plus className="h-4 w-4" />
                    </Link>
                  </div>
                </div>

                {/* Flowing Skyline & Ocean Wave Illustration */}
                <svg
                  viewBox="0 0 600 320"
                  className="pointer-events-none hidden md:block absolute right-0 bottom-0 h-full w-[58%] max-w-[620px]"
                  fill="none"
                  preserveAspectRatio="xMaxYMax slice"
                >
                  <defs>
                    <linearGradient id="llWaveA" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#0D9488" stopOpacity="0.72" />
                    </linearGradient>
                    <linearGradient id="llWaveB" x1="0.2" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="#0F766E" stopOpacity="0.95" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M80 320 C220 265, 360 150, 600 20 L600 320 Z"
                    fill="url(#llWaveA)"
                  />
                  <path
                    d="M170 320 C310 275, 440 210, 600 110 L600 320 Z"
                    fill="url(#llWaveB)"
                  />
                  {/* City Skyline Towers */}
                  <rect x="260" y="135" width="32" height="145" rx="3" fill="#1E40AF" fillOpacity="0.55" />
                  <rect x="300" y="95" width="36" height="185" rx="3" fill="#0369A1" fillOpacity="0.78" />
                  <rect x="344" y="65" width="42" height="215" rx="3" fill="#0E7490" fillOpacity="0.88" />
                  <rect x="394" y="38" width="46" height="242" rx="3" fill="#0284C7" fillOpacity="0.92" />
                  <rect x="448" y="88" width="38" height="192" rx="3" fill="#0F766E" fillOpacity="0.88" />
                  <rect x="494" y="118" width="34" height="162" rx="3" fill="#155E75" fillOpacity="0.85" />
                  {/* Windows */}
                  <rect x="405" y="54" width="6" height="10" fill="#E0F2FE" />
                  <rect x="417" y="54" width="6" height="10" fill="#E0F2FE" />
                  <rect x="405" y="72" width="6" height="10" fill="#E0F2FE" />
                  <rect x="417" y="72" width="6" height="10" fill="#E0F2FE" />
                  <rect x="354" y="82" width="6" height="9" fill="#CCFBF1" />
                  <rect x="366" y="82" width="6" height="9" fill="#CCFBF1" />
                  <rect x="354" y="98" width="6" height="9" fill="#CCFBF1" />
                  <rect x="366" y="98" width="6" height="9" fill="#CCFBF1" />
                  {/* Greenery */}
                  <circle cx="242" cy="268" r="14" fill="#14B8A6" fillOpacity="0.7" />
                  <circle cx="288" cy="272" r="11" fill="#10B981" fillOpacity="0.75" />
                  <circle cx="536" cy="266" r="15" fill="#0D9488" fillOpacity="0.75" />
                </svg>
              </section>

              {/* Compact Quick Portfolio Strip */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  {
                    to: '/dashboard/landlord/properties',
                    label: 'My Properties',
                    value: props.length,
                    sub: `${publishedCount} published`,
                  },
                  {
                    to: '/dashboard/landlord/matches',
                    label: 'Booking Requests',
                    value: bookings.length,
                    sub: `${bookings.filter((b: any) => b.status === 'pending').length} pending approval`,
                  },
                  {
                    to: '/dashboard/landlord/negotiation',
                    label: 'GenAI Negotiation',
                    value: enquiries.length,
                    sub: 'tenant enquiries',
                  },
                  {
                    to: '/dashboard/landlord/maintenance',
                    label: 'Maintenance',
                    value: openTickets.length,
                    sub: `${ownedReviews.length} reviews`,
                  },
                ].map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition hover:border-teal-300 hover:shadow-sm"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {item.label}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900">{item.value}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-teal-600">{item.sub} →</p>
                  </Link>
                ))}
              </div>

              {/* Direct Booking Requests Panel on Landlord Dashboard */}
              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <CalendarCheck className="h-5 w-5 text-teal-600" /> Booking Requests ({bookings.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Accept or reject incoming room bookings in real time. Accepted requests update the tenant&apos;s My Bookings immediately.
                    </p>
                  </div>
                  <Link
                    to="/dashboard/landlord/matches"
                    className="text-xs font-semibold text-teal-600 hover:underline"
                  >
                    Open Booking Requests →
                  </Link>
                </div>
                {bookings.length === 0 ? (
                  renderBookingEmptyState()
                ) : (
                  <div className="space-y-4">{bookings.map(renderBookingCard)}</div>
                )}
              </section>
            </div>
          }
        />

        <Route
          path="properties"
          element={
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <Building2 className="h-6 w-6 text-teal-600" /> My Properties ({filteredProps.length})
                  </h1>
                  <p className="text-sm text-slate-500">
                    Upload photos, edit property details, delete listings, or submit drafts for Admin review.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    to="/dashboard/landlord/add-property"
                    onClick={() => {
                      setEditingPropertyId(null);
                      setAddMode('existing');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-teal-300"
                  >
                    <CopyPlus className="h-4 w-4 text-teal-600" /> Add Existing
                  </Link>
                  <Link
                    to="/dashboard/landlord/add-property"
                    onClick={() => {
                      setEditingPropertyId(null);
                      setAddMode('new');
                      setForm({ ...EMPTY_FORM });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Plus className="h-4 w-4" /> Add Property
                  </Link>
                </div>
              </div>

              {filteredProps.length === 0 ? (
                <EmptyState
                  title="No properties found"
                  description="Click 'Add Property' in the side menu to create or import a property listing."
                />
              ) : (
                <div className="space-y-4">
                  {filteredProps.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-base text-slate-900">{p.title}</p>
                          <p className="text-slate-500 mt-0.5">
                            {p.property_type.toUpperCase()} • {p.locality}, {p.city}
                            {p.prices[0]
                              ? ` • ${formatCurrency(p.prices[0].amount)}/${p.prices[0].billing_period}`
                              : ''}
                          </p>
                          {p.moderation_note && (
                            <p className="text-amber-700 mt-1 font-medium">
                              Admin Note: {p.moderation_note}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-3 py-1 font-bold uppercase text-slate-700 border border-slate-200">
                            {p.status.replace('_', ' ')}
                          </span>
                          {p.is_booked && (
                            <span className="rounded-full bg-rose-50 px-3 py-1 font-bold uppercase text-rose-700 border border-rose-200">
                              Already Booked
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (alertTargetPropertyId === p.id) {
                                setAlertTargetPropertyId(null);
                              } else {
                                setAlertTargetBookingId(null);
                                setAlertTargetPropertyId(p.id);
                                const tenantChoices = tenantsQ.data?.items || [];
                                if (!alertTenantId && tenantChoices[0]) {
                                  setAlertTenantId(String(tenantChoices[0].id));
                                }
                                setAlertMessage(
                                  p.is_booked
                                    ? `Property Manager Alert: "${p.title}" is already booked${p.booked_until ? ` through ${p.booked_until}` : ''} and is currently unavailable for additional bookings.`
                                    : `Availability Alert from Property Manager for "${p.title}".`
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <Bell className="h-3.5 w-3.5" />
                            {alertTargetPropertyId === p.id ? 'Close Alert' : 'Send Alert to Tenant'}
                          </button>
                          {p.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => submitReviewMutation.mutate(p.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 font-semibold text-white hover:bg-teal-700"
                            >
                              <Send className="h-3.5 w-3.5" /> Submit for Review
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Update
                          </button>
                          {confirmDeleteId === p.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => deleteMutation.mutate(p.id)}
                                disabled={deleteMutation.isPending}
                                className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-600"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inline Send Alert to Tenant composer on My Properties */}
                      {alertTargetPropertyId === p.id && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            sendTenantAlertMutation.mutate({
                              property_id: p.id,
                              tenant_id: alertTenantId ? Number(alertTenantId) : undefined,
                              title: `Property Alert: ${p.title}`,
                              message: alertMessage,
                            });
                          }}
                          className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2.5"
                        >
                          <div className="grid gap-2 sm:grid-cols-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                                Select Tenant
                              </label>
                              <select
                                value={alertTenantId}
                                onChange={(e) => setAlertTenantId(e.target.value)}
                                required
                                className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                              >
                                <option value="">Select tenant...</option>
                                {(tenantsQ.data?.items || []).map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({t.email})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                                Alert Message
                              </label>
                              <input
                                type="text"
                                required
                                minLength={5}
                                value={alertMessage}
                                onChange={(e) => setAlertMessage(e.target.value)}
                                placeholder="Enter availability or booking alert message..."
                                className="w-full rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs"
                              />
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              disabled={!alertTenantId || alertMessage.trim().length < 5 || sendTenantAlertMutation.isPending}
                              className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                            >
                              {sendTenantAlertMutation.isPending ? 'Sending...' : 'Send Alert to Tenant'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAlertTargetPropertyId(null)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}

                      {/* Property Photos Gallery + Quick Upload */}
                      <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3">
                        {p.images.map((img) => (
                          <div key={img.id} className="relative group">
                            <img
                              src={resolveImageUrl(img.url)}
                              alt={img.caption || p.title}
                              className="h-16 w-24 rounded-lg object-cover border border-slate-200"
                            />
                            <button
                              type="button"
                              onClick={() => deleteImageMutation.mutate({ propertyId: p.id, imageId: img.id })}
                              title="Remove photo"
                              className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-700"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-teal-300 bg-teal-50/40 px-3 py-2 font-semibold text-teal-700 hover:bg-teal-50">
                          <ImagePlus className="h-4 w-4" />
                          {uploadingPropId === p.id ? 'Uploading...' : 'Upload Photo'}
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp"
                            multiple
                            className="hidden"
                            onChange={(e) => handleQuickImageUpload(p.id, e.target.files)}
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          }
        />

        <Route
          path="add-property"
          element={
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <PlusSquare className="h-6 w-6 text-teal-600" />
                    {editingPropertyId ? `Update Property #${editingPropertyId}` : 'Add Property Listing'}
                  </h1>
                  <p className="text-sm text-slate-500">
                    Create a new listing with images or import an existing catalog property into your portfolio.
                  </p>
                </div>

                {!editingPropertyId && (
                  <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setAddMode('new')}
                      className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                        addMode === 'new' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Create New
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode('existing')}
                      className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                        addMode === 'existing' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Add Existing ({catalogProps.length})
                    </button>
                  </div>
                )}
              </div>

              {addMode === 'existing' && !editingPropertyId ? (
                <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <CopyPlus className="h-5 w-5 text-teal-600" /> Existing Catalog Properties ({catalogProps.length})
                  </h2>
                  {catalogProps.length === 0 ? (
                    <EmptyState title="No existing properties found" description="Switch to Create New above." />
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {catalogProps.map((item) => (
                        <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-3">
                          <div className="flex gap-3">
                            <img
                              src={resolveImageUrl(item.images?.[0]?.url)}
                              alt={item.title}
                              className="h-20 w-24 shrink-0 rounded-lg object-cover bg-slate-200"
                            />
                            <div className="flex-1 min-w-0 flex flex-col justify-between">
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <p className="font-bold text-sm text-slate-900 truncate">{item.title}</p>
                                  <span className="shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700 border border-teal-100">
                                    {item.images.length} photo{item.images.length === 1 ? '' : 's'}
                                  </span>
                                </div>
                                <p className="text-slate-500">
                                  {item.property_type.toUpperCase()} • {item.locality}, {item.city}
                                  {item.prices[0] ? ` • ${formatCurrency(item.prices[0].amount)}/${item.prices[0].billing_period}` : ''}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2 mt-2">
                                <button
                                  type="button"
                                  onClick={() => cloneExistingMutation.mutate(item)}
                                  disabled={cloneExistingMutation.isPending}
                                  className="rounded-lg bg-teal-600 px-3 py-1.5 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                                >
                                  + Add to My Properties
                                </button>
                                <button
                                  type="button"
                                  onClick={() => prefillFromExisting(item)}
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  Customize First
                                </button>
                              </div>
                            </div>
                          </div>

                          {item.images.length > 1 && (
                            <div className="flex gap-2 overflow-x-auto border-t border-slate-200/70 pt-2.5">
                              {item.images.slice(1).map((img) => (
                                <div key={img.id} className="shrink-0 text-center">
                                  <img
                                    src={resolveImageUrl(img.url)}
                                    alt={img.caption || img.image_type}
                                    title={img.caption || img.image_type}
                                    className="h-12 w-16 rounded-md object-cover border border-slate-200 bg-white"
                                  />
                                  <p className="mt-0.5 text-[10px] text-slate-500 max-w-[64px] truncate">
                                    {img.caption || img.image_type.replace('_', ' ')}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ) : (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                  {editingPropertyId && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPropertyId(null);
                          setForm({ ...EMPTY_FORM });
                          setSelectedFiles([]);
                          navigate('/dashboard/landlord/properties');
                        }}
                        className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Cancel Edit
                      </button>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Listing Title</label>
                      <input placeholder="e.g. GreenView Executive PG" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Accommodation Type</label>
                      <select value={form.property_type} onChange={(e) => setForm({ ...form, property_type: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                        <option value="house">House</option>
                        <option value="pg">PG Accommodation</option>
                        <option value="hostel">Hostel</option>
                        <option value="hotel">Hotel</option>
                        <option value="resort">Resort</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">City</label>
                      <input placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Locality</label>
                      <input placeholder="Locality" value={form.locality} onChange={(e) => setForm({ ...form, locality: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Street Address</label>
                      <input placeholder="Street Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Amenities (comma-separated)</label>
                      <input placeholder="Wi-Fi, Power Backup, Laundry" value={form.amenities} onChange={(e) => setForm({ ...form, amenities: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Rent / Price Amount</label>
                      <input type="number" placeholder="Price Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Billing Period</label>
                      <select value={form.billing_period} onChange={(e) => setForm({ ...form, billing_period: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                        <option value="monthly">Monthly</option>
                        <option value="weekly">Weekly</option>
                        <option value="nightly">Nightly</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Deposit Amount</label>
                      <input type="number" placeholder="Deposit Amount" value={form.deposit_amount} onChange={(e) => setForm({ ...form, deposit_amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Utility Charges</label>
                      <input type="number" placeholder="Utility Charges" value={form.utility_charges} onChange={(e) => setForm({ ...form, utility_charges: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Max Capacity (Guests)</label>
                      <input type="number" min={1} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Bedrooms</label>
                        <input type="number" min={0} value={form.bedrooms} onChange={(e) => setForm({ ...form, bedrooms: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Bathrooms</label>
                        <input type="number" min={1} value={form.bathrooms} onChange={(e) => setForm({ ...form, bathrooms: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 text-xs rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Upload Property Photos (JPG, PNG, WEBP)</label>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        multiple
                        onChange={(e) => setSelectedFiles(e.target.files ? Array.from(e.target.files) : [])}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                      />
                      {selectedFiles.length > 0 && (
                        <p className="mt-1 text-emerald-700 font-medium">{selectedFiles.length} file(s) ready to upload.</p>
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Or Image URL (optional)</label>
                      <input
                        placeholder="https://images.unsplash.com/..."
                        value={form.imageUrl}
                        onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  <div className="text-xs">
                    <label className="block font-semibold text-slate-600 mb-1">Description (min 15 chars)</label>
                    <textarea
                      rows={3}
                      placeholder="Detailed description (minimum 15 chars)..."
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 p-3 text-xs"
                    />
                  </div>

                  <div className="flex gap-2">
                    {editingPropertyId ? (
                      <button
                        type="button"
                        onClick={() => updateMutation.mutate()}
                        disabled={updateMutation.isPending}
                        className="rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        {updateMutation.isPending ? 'Updating...' : 'Save Property Changes'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => createMutation.mutate()}
                        disabled={createMutation.isPending}
                        className="rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        {createMutation.isPending ? 'Saving...' : 'Save Draft Listing'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          }
        />

        <Route
          path="matches"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Users className="h-6 w-6 text-teal-600" /> Booking Requests ({bookings.length})
                </h1>
                <p className="text-sm text-slate-500">
                  Review tenant booking details, rent, and booking dates, then Accept or Reject requests.
                </p>
              </div>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CalendarCheck className="h-5 w-5 text-teal-600" /> Booking Requests
                </h2>
                {bookings.length === 0 ? (
                  renderBookingEmptyState()
                ) : (
                  <div className="space-y-4">{bookings.map(renderBookingCard)}</div>
                )}
              </section>
            </div>
          }
        />

        <Route path="booking-requests" element={<Navigate to="/dashboard/landlord/matches" replace />} />

        <Route
          path="negotiation"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="h-6 w-6 text-violet-600" /> GenAI Negotiation & Enquiries ({enquiries.length})
                </h1>
                <p className="text-sm text-slate-500">
                  Review tenant negotiation drafts, proposed rents, and send grounded landlord replies.
                </p>
              </div>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                {enquiries.length === 0 ? (
                  <EmptyState
                    title="No negotiation messages yet"
                    description="Enquiries and AI-assisted negotiation offers sent by tenants appear here."
                  />
                ) : (
                  <div className="space-y-3">
                    {enquiries.map((e: any) => (
                      <div key={e.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-2.5">
                        <div className="flex flex-wrap justify-between gap-2 font-bold text-slate-800">
                          <span>{e.sender_name} on {e.property_title}</span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 uppercase text-teal-700 border border-teal-100">
                            {e.status}
                          </span>
                        </div>
                        {e.proposed_price && (
                          <p className="font-semibold text-violet-700">
                            Proposed Offer: {formatCurrency(e.proposed_price)}
                            {e.proposed_move_in ? ` • Move-in: ${e.proposed_move_in}` : ''}
                          </p>
                        )}
                        <p className="text-slate-700">{e.message}</p>
                        {e.landlord_reply && (
                          <p className="rounded-lg bg-white p-2.5 text-emerald-800 border border-emerald-100">
                            <strong>Your reply:</strong> {e.landlord_reply}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <input
                            placeholder="Write your reply or counter-offer..."
                            value={replyMap[e.id] || ''}
                            onChange={(ev) => setReplyMap({ ...replyMap, [e.id]: ev.target.value })}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                          />
                          <button
                            type="button"
                            onClick={() => replyMap[e.id] && replyMutation.mutate({ id: e.id, text: replyMap[e.id] })}
                            className="rounded-lg bg-teal-600 px-4 py-1.5 font-semibold text-white hover:bg-teal-700"
                          >
                            Reply
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          }
        />

        <Route
          path="maintenance"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="h-6 w-6 text-teal-600" /> Maintenance Requests ({openTickets.length} Open)
                </h1>
                <p className="text-sm text-slate-500">
                  Assign technicians, review AI priority triage, and track repair completions.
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
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquareQuote className="h-6 w-6 text-teal-600" /> Tenant Feedback and Ratings ({ownedReviews.length})
                </h1>
                <p className="text-sm text-slate-500">
                  Inspect verified stay reviews, property manager ratings, and tenant preference-based feedback across your properties.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Total Reviews</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">{ownedReviews.length}</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Property Rating</p>
                  <p className="mt-1 text-2xl font-extrabold text-amber-600">{avgPropertyRating} / 5</p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Property Manager Rating</p>
                  <p className="mt-1 text-2xl font-extrabold text-teal-700">{avgManagerRating} / 5</p>
                </div>
              </div>

              <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                {ownedReviews.length === 0 ? (
                  <EmptyState
                    title="No tenant feedback yet"
                    description="Tenant reviews and preference-based ratings for your properties will appear here."
                  />
                ) : (
                  <div className="space-y-4">
                    {ownedReviews.map((rev: ReviewItem) => (
                      <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm text-slate-900">
                              {rev.property_title || `Property #${rev.property_id}`}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              By <strong>{rev.author_name}</strong> •{' '}
                              {rev.booking_id ? 'Verified Stay' : 'Preference-Based Rating'}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {rev.preference_fit != null && (
                              <span className="rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-700 border border-teal-100">
                                Preference Fit: {rev.preference_fit.toFixed(1)}/5
                              </span>
                            )}
                            {rev.manager_rating != null && (
                              <span className="rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-700 border border-sky-100">
                                Manager Rating: {rev.manager_rating.toFixed(1)}/5
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-700 border border-amber-200">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                              {rev.overall_rating.toFixed(1)} / 5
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
                            <strong>Manager Feedback:</strong> {rev.manager_feedback}
                          </p>
                        )}

                        {rev.responses.map((resp) => (
                          <div key={resp.id} className="rounded-lg bg-white p-2.5 text-teal-900 border border-teal-100">
                            <strong>Your Owner Response:</strong> {resp.response_text}
                          </div>
                        ))}

                        <div className="flex gap-2 pt-1">
                          <input
                            placeholder="Write an owner response to this tenant feedback (min 5 chars)..."
                            value={reviewReplyMap[rev.id] || ''}
                            onChange={(e) =>
                              setReviewReplyMap({ ...reviewReplyMap, [rev.id]: e.target.value })
                            }
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                          />
                          <button
                            type="button"
                            disabled={(reviewReplyMap[rev.id] || '').trim().length < 5 || respondReviewMutation.isPending}
                            onClick={() =>
                              respondReviewMutation.mutate({
                                reviewId: rev.id,
                                text: reviewReplyMap[rev.id],
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3.5 py-1.5 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                          >
                            <MessageSquare className="h-3.5 w-3.5" /> Respond
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          }
        />

        <Route path="alerts" element={<NotificationsPage embedded />} />

        <Route
          path="profile"
          element={
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <User className="h-6 w-6 text-teal-600" /> Landlord Profile
                </h1>
                <p className="text-sm text-slate-500">
                  Manage your full name, email address, phone number, address, and optional profile photo.
                </p>
              </div>
              <LandlordProfileEditor />
            </div>
          }
        />

        <Route path="*" element={<Navigate to="/dashboard/landlord" replace />} />
      </Routes>
    </RentMatchShell>
  );
}
