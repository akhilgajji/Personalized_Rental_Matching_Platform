import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { BookmarkPlus, Cpu, SlidersHorizontal, Sparkles } from 'lucide-react';
import { rentalApi } from '../services/rentalApi';
import { MatchRunResponse } from '../types';
import { PropertyCard } from '../components/property/PropertyCard';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';
import { useAuth } from '../app/AuthContext';

export function AiMatchPage({ embedded = false }: { embedded?: boolean }) {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [naturalQuery, setNaturalQuery] = useState(
    searchParams.get('q') || 'Quiet PG or flat in Bengaluru under 20000 with Wi-Fi and power backup'
  );
  const [locationQuery, setLocationQuery] = useState('');
  const [budgetMax, setBudgetMax] = useState(searchParams.get('budget') || '');
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [useGa, setUseGa] = useState(true);
  const [weights, setWeights] = useState({
    budget: 0.25,
    location: 0.25,
    amenities: 0.2,
    availability: 0.15,
    rating: 0.1,
    preferences: 0.05,
  });
  const [savedNotice, setSavedNotice] = useState('');

  const matchMutation = useMutation({
    mutationFn: () =>
      rentalApi.runMatch({
        natural_query: naturalQuery || undefined,
        location_query: locationQuery || undefined,
        budget_max: budgetMax ? Number(budgetMax) : undefined,
        billing_period: billingPeriod,
        weights,
        use_ga: useGa,
        top_k: 6,
      }),
  });

  useEffect(() => {
    matchMutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const result: MatchRunResponse | undefined = matchMutation.data;

  const handleSaveSearch = async () => {
    if (!user) {
      setSavedNotice('Please sign in to save search alerts.');
      return;
    }
    await rentalApi.createSavedSearch({
      name: naturalQuery.slice(0, 50) || 'Custom AI Match',
      search_json: {
        location_query: result?.extracted_criteria?.location_query || locationQuery,
        budget_max: result?.extracted_criteria?.budget_max || (budgetMax ? Number(budgetMax) : null),
        billing_period: billingPeriod,
        property_types: result?.extracted_criteria?.property_types || [],
      },
      alert_enabled: true,
    });
    setSavedNotice('Saved search with smart match alerts enabled!');
  };

  return (
    <div className={embedded ? 'space-y-6' : 'mx-auto max-w-7xl px-4 py-8 sm:px-6'}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-indigo-600" /> AI Matching & Genetic Optimization
          </h1>
          <p className="text-sm text-slate-500">
            Natural-language constraint extraction + hard filters + Genetic Algorithm shortlist optimization.
          </p>
        </div>
        {result && result.matches.length > 0 && (
          <Link
            to={`/compare?ids=${result.matches
              .slice(0, 3)
              .map((m) => m.property.id)
              .join(',')}`}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600"
          >
            Compare Top {Math.min(3, result.matches.length)} & Draft Negotiation
          </Link>
        )}
      </div>

      {/* Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm mb-8">
        <div className="grid gap-4 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Describe your ideal accommodation
            </label>
            <input
              type="text"
              value={naturalQuery}
              onChange={(e) => setNaturalQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              placeholder="e.g. PG in Koramangala under 15k with Wi-Fi and meals"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Override Location (optional)
            </label>
            <input
              type="text"
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              placeholder="City or locality"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Max Budget</label>
              <input
                type="number"
                value={budgetMax}
                onChange={(e) => setBudgetMax(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                placeholder="Auto"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Period</label>
              <select
                value={billingPeriod}
                onChange={(e) => setBillingPeriod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2.5 text-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="nightly">Nightly</option>
              </select>
            </div>
          </div>
        </div>

        {/* GA Weights */}
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Fitness Weights (Auto-normalized)
            </span>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={useGa}
                onChange={(e) => setUseGa(e.target.checked)}
                className="rounded text-indigo-600"
              />
              Enable Genetic Algorithm Optimization (vs Baseline Sort)
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {(Object.keys(weights) as (keyof typeof weights)[]).map((key) => (
              <div key={key} className="rounded-lg bg-slate-50 p-2.5">
                <div className="flex justify-between text-[11px] font-semibold text-slate-600 capitalize">
                  <span>{key}</span>
                  <span>{Math.round(weights[key] * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.05}
                  value={weights[key]}
                  onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                  className="mt-1 w-full accent-indigo-600"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={() => matchMutation.mutate()}
            disabled={matchMutation.isPending}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Cpu className="h-4 w-4" />
            {matchMutation.isPending ? 'Optimizing...' : 'Run AI Match'}
          </button>
          <button
            type="button"
            onClick={handleSaveSearch}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <BookmarkPlus className="h-4 w-4" /> Save Search Alert
          </button>
          {savedNotice && <span className="text-xs font-medium text-emerald-700">{savedNotice}</span>}
        </div>
      </div>

      {matchMutation.isPending && <LoadingState message="Evaluating hard constraints and running Genetic Algorithm..." />}
      {matchMutation.isError && <ErrorState onRetry={() => matchMutation.mutate()} />}

      {result && !matchMutation.isPending && (
        <div className="space-y-6">
          {/* Telemetry strip */}
          <div className="grid gap-3 sm:grid-cols-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-xs">
            <div>
              <span className="text-slate-500">Algorithm Strategy</span>
              <p className="font-bold text-indigo-900 uppercase">{result.selected_strategy} ({result.algorithm_version})</p>
            </div>
            <div>
              <span className="text-slate-500">GA vs Baseline Score</span>
              <p className="font-bold text-slate-900">
                {result.ga_top_score.toFixed(3)} vs {result.baseline_top_score.toFixed(3)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Generations / Time</span>
              <p className="font-bold text-slate-900">{result.generations_run} gens in {result.execution_ms} ms</p>
            </div>
            <div>
              <span className="text-slate-500">Hard-Filtered Out</span>
              <p className="font-bold text-slate-900">{result.excluded_count} properties excluded</p>
            </div>
          </div>

          {result.extracted_criteria?.needs_confirmation && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <strong>Need quick clarification:</strong>{' '}
              {result.extracted_criteria.clarification_questions.join(' ')}
            </div>
          )}

          {result.matches.length === 0 ? (
            <EmptyState
              title="No properties passed all hard filters"
              description="Try increasing your max budget or broadening your location query."
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {result.matches.map((m) => (
                <div key={m.property.id} className="flex flex-col gap-2">
                  <PropertyCard
                    property={m.property}
                    matchScore={m.total_score}
                    explanation={`#${m.rank}: ${m.explanation}`}
                  />
                  <div className="rounded-xl border border-slate-200 bg-white p-3 text-[11px]">
                    <p className="font-semibold text-slate-700 mb-1.5">Score Breakdown</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {Object.entries(m.score_breakdown).map(([k, v]) => (
                        <div key={k} className="rounded bg-slate-50 px-2 py-1 flex justify-between">
                          <span className="capitalize text-slate-500">{k}</span>
                          <span className="font-bold text-slate-800">{Math.round(v * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
