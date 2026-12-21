import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Heart, MapPin, ShieldAlert, Star, Users } from 'lucide-react';
import { useSavedProperties } from '../hooks/useSavedProperties';
import { rentalApi } from '../services/rentalApi';
import { InteractiveMap } from '../components/property/InteractiveMap';
import { ErrorState, LoadingState } from '../components/common/StateViews';
import { formatCurrency, PROPERTY_TYPE_LABELS, resolveImageUrl } from '../utils/format';
import { emitBookingSync } from '../utils/bookingSync';
import { useAuth } from '../app/AuthContext';

export function PropertyDetailsPage() {
  const { id } = useParams();
  const propertyId = Number(id);
  const { user } = useAuth();
  const qc = useQueryClient();
  const { savedIds, toggleSave } = useSavedProperties();
  const isSaved = savedIds.has(propertyId);
  const canGiveFeedback = !!user && ['tenant', 'guest', 'admin'].includes(user.role);

  const [poiCategory, setPoiCategory] = useState<string>('');
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [guestsCount, setGuestsCount] = useState(1);
  const [manualPeriod, setManualPeriod] = useState<string | null>(null);
  const [bookingFeedback, setBookingFeedback] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState('');
  const [prefFeedback, setPrefFeedback] = useState({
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

  const propQuery = useQuery({
    queryKey: ['property', propertyId],
    queryFn: () => rentalApi.getProperty(propertyId),
    enabled: !!propertyId,
  });

  const nearbyQuery = useQuery({
    queryKey: ['nearby', propertyId, poiCategory],
    queryFn: () => rentalApi.getNearbyPlaces(propertyId, poiCategory || undefined, 12),
    enabled: !!propertyId,
  });

  const areaSummaryQuery = useQuery({
    queryKey: ['area-summary', propertyId],
    queryFn: () => rentalApi.getAreaSummary(propertyId),
    enabled: !!propertyId,
  });

  const reviewsQuery = useQuery({
    queryKey: ['reviews', propertyId],
    queryFn: () => rentalApi.listReviews(propertyId),
    enabled: !!propertyId,
  });

  const reviewSummaryQuery = useQuery({
    queryKey: ['review-summary', propertyId],
    queryFn: () => rentalApi.getReviewSummary(propertyId),
    enabled: !!propertyId,
  });

  const myProfileQuery = useQuery({
    queryKey: ['my-profile'],
    queryFn: rentalApi.getMyProfile,
    enabled: canGiveFeedback,
  });

  const submitFeedbackMutation = useMutation({
    mutationFn: () => rentalApi.submitReview(propertyId, prefFeedback),
    onSuccess: () => {
      setFeedbackNotice('Preference-based feedback & rating published!');
      setPrefFeedback({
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
      qc.invalidateQueries({ queryKey: ['reviews', propertyId] });
      qc.invalidateQueries({ queryKey: ['review-summary', propertyId] });
      qc.invalidateQueries({ queryKey: ['property', propertyId] });
      qc.invalidateQueries({ queryKey: ['my-reviews'] });
      qc.invalidateQueries({ queryKey: ['manager-reviews'] });
      qc.invalidateQueries({ queryKey: ['admin-all-reviews'] });
    },
    onError: (err: any) => {
      setFeedbackNotice(err.response?.data?.detail || 'Could not submit feedback.');
    },
  });

  const stayDays = (() => {
    if (!startDate || !endDate) return 0;
    const ms = new Date(endDate).getTime() - new Date(startDate).getTime();
    return Math.round(ms / 86400000);
  })();

  const availablePrices = propQuery.data?.prices || [];
  const hasNightly = availablePrices.some((p) => p.billing_period === 'nightly');
  const hasWeekly = availablePrices.some((p) => p.billing_period === 'weekly');

  const autoBillingPeriod = (() => {
    if (stayDays > 0 && stayDays < 7 && hasNightly) return 'nightly';
    if (stayDays >= 7 && stayDays < 28 && hasWeekly) return 'weekly';
    return availablePrices[0]?.billing_period || 'monthly';
  })();

  const activeBillingPeriod =
    manualPeriod && availablePrices.some((p) => p.billing_period === manualPeriod)
      ? manualPeriod
      : autoBillingPeriod;

  const computeQuote = (
    p: {
      amount: number;
      currency: string;
      billing_period: string;
      deposit_amount: number;
      tax_percent: number;
      utility_charges: number;
      mandatory_charges: number;
    },
    days: number,
    guests: number
  ) => {
    const periodDays = p.billing_period === 'nightly' ? 1 : p.billing_period === 'weekly' ? 7 : 30;
    const effectiveGuests = Math.max(1, guests || 1);
    const durationFactor = days > 0 ? days / periodDays : 1;
    const stayBase = Math.round(p.amount * durationFactor * effectiveGuests * 100) / 100;
    const taxes = Math.round(stayBase * ((p.tax_percent || 0) / 100) * 100) / 100;
    const utilities =
      Math.round(((p.utility_charges || 0) + (p.mandatory_charges || 0)) * durationFactor * 100) / 100;
    const deposit = Math.round((p.deposit_amount || 0) * effectiveGuests * 100) / 100;
    const totalPayable = Math.round((stayBase + taxes + utilities) * 100) / 100;
    return { stayBase, taxes, utilities, deposit, totalPayable, effectiveGuests };
  };

  const bookingMutation = useMutation({
    mutationFn: () =>
      rentalApi.createBooking({
        property_id: propertyId,
        start_date: startDate,
        end_date: endDate,
        billing_period: activeBillingPeriod,
        guests_count: Math.max(1, guestsCount || 1),
      }),
    onSuccess: (res) => {
      const quotedText =
        res.quoted_price != null ? ` • Quoted: ${formatCurrency(res.quoted_price)}` : '';
      setBookingFeedback(`Booking request #${res.id} submitted (${res.status})${quotedText}! Sent to ${propQuery.data?.owner_name || 'the landlord'}.`);
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['landlord-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
      qc.invalidateQueries({ queryKey: ['landlord-notifications'] });
      qc.invalidateQueries({ queryKey: ['property', propertyId] });
      qc.invalidateQueries({ queryKey: ['search-properties'] });
      qc.invalidateQueries({ queryKey: ['featured-properties'] });
      qc.invalidateQueries({ queryKey: ['properties-for-tenant'] });
      emitBookingSync('created');
    },
    onError: (err: any) => {
      setBookingFeedback(err.response?.data?.detail || 'Booking request failed.');
      qc.invalidateQueries({ queryKey: ['property', propertyId] });
      qc.invalidateQueries({ queryKey: ['my-notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  if (propQuery.isLoading) return <LoadingState message="Loading property details..." />;
  if (propQuery.isError || !propQuery.data) return <ErrorState title="Property not found" />;

  const prop = propQuery.data;
  const nearby = nearbyQuery.data?.items || [];
  const markers = [
    {
      lat: prop.latitude,
      lon: prop.longitude,
      title: prop.title,
      subtitle: 'Selected Property',
      color: '#4f46e5',
    },
    ...nearby.map((n) => ({
      lat: n.latitude,
      lon: n.longitude,
      title: n.name,
      subtitle: `${n.category.toUpperCase()} • ${n.distance_km} km (~${n.estimated_drive_min} min drive)`,
      color: '#059669',
    })),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-10">
      {/* Header + Cover */}
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="relative">
              <img
                src={resolveImageUrl(prop.images?.[activeImgIdx]?.url || prop.images?.[0]?.url)}
                alt={prop.images?.[activeImgIdx]?.caption || prop.title}
                className="h-80 w-full object-cover"
              />
              {prop.images?.[activeImgIdx]?.caption && (
                <span className="absolute bottom-3 left-3 rounded-full bg-slate-900/75 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                  {prop.images[activeImgIdx].caption}
                </span>
              )}
            </div>
            {prop.images && prop.images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto bg-slate-50 px-4 py-3 border-b border-slate-100">
                {prop.images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImgIdx(idx)}
                    className={`shrink-0 text-left rounded-lg overflow-hidden border-2 transition ${
                      activeImgIdx === idx ? 'border-indigo-600 ring-1 ring-indigo-500' : 'border-slate-200 opacity-85 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={resolveImageUrl(img.url)}
                      alt={img.caption || prop.title}
                      className="h-16 w-24 object-cover"
                    />
                    <p className="bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 truncate max-w-[96px]">
                      {img.caption || img.image_type.replace('_', ' ')}
                    </p>
                  </button>
                ))}
              </div>
            )}
            <div className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
                  {PROPERTY_TYPE_LABELS[prop.property_type] || prop.property_type}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleSave(prop.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      isSaved
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:text-rose-600'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isSaved ? 'fill-rose-600 text-rose-600' : ''}`} />
                    {isSaved ? 'Saved' : 'Save Property'}
                  </button>
                  {isSaved && (
                    <Link
                      to="/dashboard/tenant/saved"
                      className="text-xs font-semibold text-teal-600 hover:underline"
                    >
                      View Saved List →
                    </Link>
                  )}
                  <div className="flex items-center gap-1.5 text-sm font-bold text-amber-600">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    {prop.review_count > 0 ? `${prop.avg_rating.toFixed(1)} (${prop.review_count} stays)` : 'New Listing'}
                  </div>
                </div>
              </div>

              <h1 className="mt-3 text-2xl font-extrabold text-slate-900 sm:text-3xl">{prop.title}</h1>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                <MapPin className="h-4 w-4 text-slate-400" />
                {prop.address}, {prop.locality}, {prop.city}
              </p>

              <p className="mt-4 text-sm leading-relaxed text-slate-700">{prop.description}</p>

              <div className="mt-6 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs font-medium text-slate-600">
                <span className="flex items-center gap-1"><Users className="h-4 w-4" /> Max {prop.capacity} guests</span>
                <span>{prop.bedrooms} Bedrooms</span>
                <span>{prop.bathrooms} Bathrooms</span>
                <span>Host: {prop.owner_name || 'Verified Host'}</span>
              </div>

              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase text-slate-500 mb-2">Amenities</h3>
                <div className="flex flex-wrap gap-2">
                  {prop.amenities.map((a) => (
                    <span key={a} className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                      {a}
                    </span>
                  ))}
                </div>
              </div>

              {prop.house_rules.length > 0 && (
                <div className="mt-5">
                  <h3 className="text-xs font-bold uppercase text-slate-500 mb-2">House Rules</h3>
                  <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
                    {prop.house_rules.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Location Intelligence & Interactive Map */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">AI Location & Area Intelligence</h2>
                <p className="text-xs text-slate-500">Nearby colleges, hospitals, transit hubs, workplaces & dining</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['', 'college', 'hospital', 'transit', 'workplace', 'restaurant'].map((cat) => (
                  <button
                    key={cat || 'all'}
                    onClick={() => setPoiCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                      poiCategory === cat
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat || 'All'}
                  </button>
                ))}
              </div>
            </div>

            {areaSummaryQuery.data && (
              <div className="rounded-xl bg-indigo-50/70 p-4 text-xs text-indigo-950">
                <p className="font-semibold mb-1">Locality Summary ({areaSummaryQuery.data.locality})</p>
                <p>{areaSummaryQuery.data.summary}</p>
              </div>
            )}

            <InteractiveMap centerLat={prop.latitude} centerLon={prop.longitude} markers={markers} />

            <div className="grid gap-2 sm:grid-cols-2">
              {nearby.slice(0, 6).map((place, idx) => (
                <div key={idx} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800">{place.name}</p>
                    <p className="text-[11px] uppercase text-slate-500">{place.category} • {place.source}</p>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <p className="font-bold text-indigo-700">{place.distance_km} km</p>
                    <p className="text-[11px] text-slate-500">{place.estimated_walk_min}m walk</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Verified & Preference-Based Reviews & AI Summary */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
            <h2 className="text-lg font-bold text-slate-900">Property Feedback & Ratings</h2>
            {reviewSummaryQuery.data && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">AI Review Summary</span>
                  <span className="text-slate-500">{reviewSummaryQuery.data.period_label}</span>
                </div>
                <p className="text-slate-700">{reviewSummaryQuery.data.summary_text}</p>
              </div>
            )}

            {canGiveFeedback && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Rate Property & Property Manager{prop.owner_name ? ` (${prop.owner_name})` : ''}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      Evaluate how well this property fits your preferences and rate your experience with the property manager.
                    </p>
                  </div>
                  {(myProfileQuery.data?.preferences?.preferred_location || myProfileQuery.data?.saved_preferences?.preferred_location) && (
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 border border-indigo-100">
                      Target: {myProfileQuery.data?.preferences?.preferred_location || myProfileQuery.data?.saved_preferences?.preferred_location}
                    </span>
                  )}
                </div>

                {feedbackNotice && (
                  <p className="rounded-lg bg-white px-3 py-2 font-semibold text-indigo-900 border border-indigo-200">
                    {feedbackNotice}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {Array.from(
                    new Set([
                      'Budget Match',
                      'Preferred Location',
                      'Amenities Match',
                      'Property Type Fit',
                      'Clean & Well Maintained',
                      ...(((myProfileQuery.data?.preferences?.preferred_amenities || myProfileQuery.data?.saved_preferences?.preferred_amenities) as string[] | undefined) || []),
                    ])
                  ).map((tag) => {
                    const active = prefFeedback.preference_tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setPrefFeedback((prev) => ({
                            ...prev,
                            preference_tags: active
                              ? prev.preference_tags.filter((t) => t !== tag)
                              : [...prev.preference_tags, tag],
                          }))
                        }
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                  {(
                    [
                      ['cleanliness', 'Cleanliness'],
                      ['maintenance', 'Maintenance'],
                      ['amenities', 'Amenities'],
                      ['communication', 'Communication'],
                      ['location', 'Location'],
                      ['preference_fit', 'Preference Fit'],
                      ['manager_rating', 'Manager Rating'],
                      ['overall_rating', 'Overall'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block font-semibold text-slate-700 mb-1 text-[11px]">{label}</label>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        step={0.5}
                        value={prefFeedback[field]}
                        onChange={(e) =>
                          setPrefFeedback({
                            ...prefFeedback,
                            [field]: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                      />
                    </div>
                  ))}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <textarea
                    rows={2}
                    placeholder="Property feedback (min 10 chars)..."
                    value={prefFeedback.review_text}
                    onChange={(e) => setPrefFeedback({ ...prefFeedback, review_text: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs"
                  />
                  <textarea
                    rows={2}
                    placeholder="Property Manager feedback (optional)..."
                    value={prefFeedback.manager_feedback}
                    onChange={(e) => setPrefFeedback({ ...prefFeedback, manager_feedback: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => submitFeedbackMutation.mutate()}
                  disabled={prefFeedback.review_text.trim().length < 10 || submitFeedbackMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submitFeedbackMutation.isPending ? 'Publishing...' : 'Submit Feedback & Rating'}
                </button>
              </div>
            )}

            <div className="space-y-3">
              {(reviewsQuery.data?.items || []).map((rev) => (
                <div key={rev.id} className="rounded-xl border border-slate-100 p-4 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800">{rev.author_name}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {rev.booking_id ? 'Verified Stay' : 'Preference Review'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {rev.preference_fit != null && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                          Preference Fit: {rev.preference_fit.toFixed(1)}/5
                        </span>
                      )}
                      {rev.manager_rating != null && (
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 font-semibold text-sky-700">
                          Manager: {rev.manager_rating.toFixed(1)}/5
                        </span>
                      )}
                      <span className="font-bold text-amber-600">{rev.overall_rating.toFixed(1)} / 5</span>
                    </div>
                  </div>
                  {(rev.preference_tags || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {rev.preference_tags!.map((tag) => (
                        <span key={tag} className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-slate-700">{rev.review_text}</p>
                  {rev.manager_feedback && (
                    <p className="rounded-lg bg-slate-50 p-2.5 text-slate-700 border border-slate-200">
                      <strong>Manager Feedback:</strong> {rev.manager_feedback}
                    </p>
                  )}
                  {rev.responses.map((resp) => (
                    <div key={resp.id} className="mt-2 rounded-lg bg-slate-50 p-2.5 text-slate-600">
                      <strong>Owner response:</strong> {resp.response_text}
                    </div>
                  ))}
                </div>
              ))}
              {reviewsQuery.data?.items?.length === 0 && (
                <p className="text-xs text-slate-500">No feedback or reviews submitted for this property yet.</p>
              )}
            </div>
          </div>
        </div>

        {/* Right Sidebar: Itemized Pricing & Booking */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 sticky top-20">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Transparent Pricing Breakdown</h2>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                {stayDays > 0
                  ? `${stayDays} day${stayDays > 1 ? 's' : ''} • ${Math.max(1, guestsCount)} guest${guestsCount > 1 ? 's' : ''}`
                  : `${Math.max(1, guestsCount)} guest${guestsCount > 1 ? 's' : ''}`}
              </span>
            </div>

            {prop.prices.map((p, i) => {
              const q = computeQuote(p, stayDays, guestsCount);
              const isSelected = p.billing_period === activeBillingPeriod;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setManualPeriod(p.billing_period)}
                  className={`w-full text-left rounded-xl border p-4 text-xs space-y-1.5 transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                      : 'border-slate-200 bg-white hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <span className="text-lg font-extrabold text-slate-900">
                        {formatCurrency(q.stayBase, p.currency)}
                      </span>
                      <span className="ml-1.5 text-[11px] font-medium text-slate-500">
                        ({formatCurrency(p.amount, p.currency)}/{p.billing_period})
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isSelected ? `Selected • ${p.billing_period}` : `per ${p.billing_period}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Refundable Deposit</span>
                    <span className="font-semibold">{formatCurrency(q.deposit, p.currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Taxes ({p.tax_percent}%)</span>
                    <span className="font-semibold">{formatCurrency(q.taxes, p.currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Utilities / Mandatory</span>
                    <span className="font-semibold">{formatCurrency(q.utilities, p.currency)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200/70 pt-1.5 font-bold text-slate-900">
                    <span>{stayDays > 0 ? `Estimated Stay Total (${stayDays}d)` : 'Estimated Period Total'}</span>
                    <span className="text-indigo-700">{formatCurrency(q.totalPayable, p.currency)}</span>
                  </div>
                  {p.charge_notes && <p className="pt-1 text-[11px] text-slate-500">{p.charge_notes}</p>}
                </button>
              );
            })}

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-indigo-600" /> Request Booking
                </h3>
                <span className="text-[11px] font-medium text-slate-500">
                  Host: <strong className="text-slate-700">{prop.owner_name || 'Verified Host'}</strong>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Check-in</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Check-out</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Guests (max {prop.capacity})
                </label>
                <input
                  type="number"
                  min={1}
                  max={prop.capacity}
                  value={guestsCount}
                  onChange={(e) =>
                    setGuestsCount(Math.min(prop.capacity, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>

              {(() => {
                const selectedPriceObj =
                  prop.prices.find((p) => p.billing_period === activeBillingPeriod) || prop.prices[0];
                if (!selectedPriceObj) return null;
                if (startDate && endDate && stayDays <= 0) {
                  return (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                      Check-out date must be after Check-in date.
                    </div>
                  );
                }
                const liveQuote = computeQuote(selectedPriceObj, stayDays, guestsCount);
                return (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs space-y-1">
                    <div className="flex justify-between font-bold text-indigo-950">
                      <span>
                        {stayDays > 0
                          ? `Live Total (${stayDays} day${stayDays > 1 ? 's' : ''}, ${liveQuote.effectiveGuests} guest${liveQuote.effectiveGuests > 1 ? 's' : ''})`
                          : `Rate (${liveQuote.effectiveGuests} guest${liveQuote.effectiveGuests > 1 ? 's' : ''}, ${selectedPriceObj.billing_period})`}
                      </span>
                      <span className="text-sm text-indigo-700">
                        {formatCurrency(liveQuote.totalPayable, selectedPriceObj.currency)}
                      </span>
                    </div>
                    {liveQuote.deposit > 0 && (
                      <p className="text-[11px] text-indigo-900/80">
                        + {formatCurrency(liveQuote.deposit, selectedPriceObj.currency)} refundable deposit
                      </p>
                    )}
                  </div>
                );
              })()}

              {prop.booked_by_other && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800 space-y-1">
                  <p className="font-bold">Already Booked</p>
                  <p>
                    This property/room is currently reserved{prop.booked_until ? ` through ${prop.booked_until}` : ''} and cannot be booked by another guest.
                  </p>
                </div>
              )}
              {prop.booked_by_me && (
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
                  You already hold a {prop.booking_status || 'active'} booking on this property{prop.booked_until ? ` (until ${prop.booked_until})` : ''}.
                </div>
              )}

              {user && ['tenant', 'guest', 'admin'].includes(user.role) ? (
                <button
                  onClick={() => bookingMutation.mutate()}
                  disabled={
                    prop.booked_by_other ||
                    !startDate ||
                    !endDate ||
                    stayDays <= 0 ||
                    bookingMutation.isPending
                  }
                  className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {prop.booked_by_other
                    ? 'Already Booked'
                    : bookingMutation.isPending
                      ? 'Submitting...'
                      : (() => {
                          const selectedPriceObj =
                            prop.prices.find((p) => p.billing_period === activeBillingPeriod) ||
                            prop.prices[0];
                          if (!selectedPriceObj || stayDays <= 0) return 'Submit Booking Request';
                          const q = computeQuote(selectedPriceObj, stayDays, guestsCount);
                          return `Submit Booking Request • ${formatCurrency(q.totalPayable, selectedPriceObj.currency)}`;
                        })()}
                </button>
              ) : user ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center text-xs text-slate-600">
                  Signed in as <strong>{user.role.replace('_', ' ')}</strong>. Only Tenant or Guest accounts can submit stay bookings.
                </div>
              ) : (
                <Link
                  to="/login"
                  className="block text-center w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-indigo-600"
                >
                  Sign in as Tenant to Book
                </Link>
              )}
              {bookingFeedback && (
                <div className="rounded-lg bg-slate-50 p-3 text-xs font-medium text-slate-800 space-y-2">
                  <div className="flex items-center gap-1.5">
                    {bookingFeedback.includes('submitted') ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
                    )}
                    <span>{bookingFeedback}</span>
                  </div>
                  {bookingFeedback.includes('submitted') && (
                    <Link
                      to="/dashboard/tenant/bookings"
                      className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
                    >
                      View in My Bookings →
                    </Link>
                  )}
                </div>
              )}

              <Link
                to={`/compare?ids=${prop.id}`}
                className="block text-center w-full rounded-xl border border-indigo-200 bg-indigo-50 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                Compare & Draft Negotiation Message
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
