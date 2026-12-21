import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, MessageSquare, Scale, Send, ShieldCheck } from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { useAuth } from '../app/AuthContext';
import { EmptyState, LoadingState } from '../components/common/StateViews';

export function CompareNegotiatePage({ embedded = false }: { embedded?: boolean }) {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const initialIds = (searchParams.get('ids') || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => n > 0);

  const [selectedIds, setSelectedIds] = useState<number[]>(initialIds);
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [budgetMax, setBudgetMax] = useState('');

  // Negotiation state
  const [negPropId, setNegPropId] = useState<number | ''>(initialIds[0] || '');
  const [moveInDate, setMoveInDate] = useState('');
  const [durationDays, setDurationDays] = useState(180);
  const [proposedPrice, setProposedPrice] = useState('');
  const [draftText, setDraftText] = useState('');
  const [sendSuccess, setSendSuccess] = useState('');

  const propsQuery = useQuery({
    queryKey: ['all-published-for-compare'],
    queryFn: () => rentalApi.listProperties(),
  });

  const compareMutation = useMutation({
    mutationFn: (ids: number[]) =>
      rentalApi.compareProperties({
        property_ids: ids,
        billing_period: billingPeriod,
        budget_max: budgetMax ? Number(budgetMax) : undefined,
      }),
  });

  const draftMutation = useMutation({
    mutationFn: () =>
      rentalApi.draftNegotiation({
        property_id: Number(negPropId),
        move_in_date: moveInDate || undefined,
        duration_days: durationDays,
        proposed_price: proposedPrice ? Number(proposedPrice) : undefined,
        billing_period: billingPeriod,
      }),
    onSuccess: (data) => {
      setDraftText(data.draft_message);
      setSendSuccess('');
    },
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      rentalApi.sendNegotiation({
        property_id: Number(negPropId),
        message: draftText,
        proposed_move_in: moveInDate || undefined,
        proposed_duration_days: durationDays,
        proposed_price: proposedPrice ? Number(proposedPrice) : undefined,
      }),
    onSuccess: () => {
      setSendSuccess('Negotiation message sent to the property owner! Track replies in your dashboard.');
    },
  });

  useEffect(() => {
    if (selectedIds.length > 0) {
      compareMutation.mutate(selectedIds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const allProps = propsQuery.data?.items || [];

  return (
    <div className={embedded ? 'space-y-8' : 'mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8'}>
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Scale className="h-6 w-6 text-indigo-600" /> Grounded Comparison & Negotiation Studio
        </h1>
        <p className="text-sm text-slate-500">
          Powered by LangGraph evidence validation — every price, fee, and amenity comes directly from verified listings.
        </p>
      </div>

      {/* Selector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-sm font-bold text-slate-800">Select up to 4 properties to compare</h2>
          <div className="flex items-center gap-2">
            <select
              value={billingPeriod}
              onChange={(e) => setBillingPeriod(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
              <option value="nightly">Nightly</option>
            </select>
            <input
              type="number"
              placeholder="Target Budget"
              value={budgetMax}
              onChange={(e) => setBudgetMax(e.target.value)}
              className="w-32 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <button
              onClick={() => selectedIds.length > 0 && compareMutation.mutate(selectedIds)}
              disabled={selectedIds.length === 0 || compareMutation.isPending}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Run LangGraph Comparison
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {allProps.map((p) => {
            const active = selectedIds.includes(p.id);
            return (
              <button
                key={p.id}
                onClick={() => toggleId(p.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300'
                }`}
              >
                {p.title}
              </button>
            );
          })}
        </div>
      </div>

      {compareMutation.isPending && <LoadingState message="Gathering database evidence and validating claims..." />}

      {compareMutation.data && (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            <div>
              <strong>AI Grounded Summary:</strong> {compareMutation.data.comparison_summary}
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {compareMutation.data.recommendations.map((rec) => (
              <div key={rec.property_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col gap-3">
                <h3 className="text-base font-bold text-slate-900">{rec.title}</h3>
                <div>
                  <p className="text-xs font-bold uppercase text-emerald-700 mb-1">Why it fits</p>
                  <ul className="list-disc pl-4 text-xs text-slate-700 space-y-1">
                    {rec.why_it_fits.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase text-amber-700 mb-1">Trade-offs</p>
                  <ul className="list-disc pl-4 text-xs text-slate-700 space-y-1">
                    {rec.compromises.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <strong>Additional Charges:</strong> {rec.extra_charges_notice}
                </div>
                <div>
                  <p className="text-xs font-bold uppercase text-indigo-700 mb-1">Questions for Owner</p>
                  <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                    {rec.questions_for_owner.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
                <button
                  onClick={() => setNegPropId(rec.property_id)}
                  className="mt-auto rounded-lg border border-indigo-200 bg-indigo-50 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Draft Negotiation for This Property
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editable Negotiation Drafter */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-1">
          <MessageSquare className="h-5 w-5 text-indigo-600" /> Negotiation Message Drafter
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          AI drafts a polite message using verified listing prices and your dates. You can edit every word before clicking Send.
        </p>

        {!user ? (
          <EmptyState title="Sign in required" description="Sign in as a Tenant or Guest to draft and send negotiation enquiries." />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <select
                value={negPropId}
                onChange={(e) => setNegPropId(Number(e.target.value))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select Property...</option>
                {allProps.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                placeholder="Stay days (e.g. 180)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                value={proposedPrice}
                onChange={(e) => setProposedPrice(e.target.value)}
                placeholder="Proposed offer price"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              onClick={() => negPropId && draftMutation.mutate()}
              disabled={!negPropId || draftMutation.isPending}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-50"
            >
              {draftMutation.isPending ? 'Generating grounded draft...' : 'Generate Grounded Draft'}
            </button>

            {draftText && (
              <div className="space-y-3">
                <textarea
                  rows={6}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => sendMutation.mutate()}
                    disabled={sendMutation.isPending || draftText.trim().length < 10}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {sendMutation.isPending ? 'Sending...' : 'Approve & Send to Owner'}
                  </button>
                  {sendSuccess && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> {sendSuccess}
                    </span>
                  )}
                  {sendMutation.isError && (
                    <span className="text-xs font-semibold text-rose-600">
                      {(sendMutation.error as any)?.response?.data?.detail || 'Failed to send negotiation message.'}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
