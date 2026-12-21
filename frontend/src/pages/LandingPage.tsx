import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BedDouble,
  Building,
  Hotel,
  LayoutDashboard,
  LogIn,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trees,
  Users,
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { rentalApi } from '../services/rentalApi';
import { PropertyCard } from '../components/property/PropertyCard';
import { EmptyState, ErrorState, LoadingState } from '../components/common/StateViews';

const ACCOMMODATION_TYPES = [
  { key: 'house', label: 'Houses & Flats', icon: Building, desc: 'Long-term homes & apartments' },
  { key: 'pg', label: 'PG Stays', icon: Users, desc: 'Furnished rooms with meals' },
  { key: 'hostel', label: 'Hostels', icon: BedDouble, desc: 'Student & co-living bunks' },
  { key: 'hotel', label: 'Hotels', icon: Hotel, desc: 'Business & nightly stays' },
  { key: 'resort', label: 'Resorts', icon: Trees, desc: 'Workations & retreats' },
];

export function LandingPage() {
  const { user } = useAuth();
  const [nlQuery, setNlQuery] = useState('');
  const navigate = useNavigate();

  const dashboardPath =
    user?.role === 'admin'
      ? '/dashboard/admin'
      : user?.role === 'landlord' || user?.role === 'property_manager'
        ? '/dashboard/landlord'
        : '/dashboard/tenant';

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['featured-properties'],
    queryFn: () => rentalApi.listProperties(),
  });

  const handleAiSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/ai-match?q=${encodeURIComponent(nlQuery)}`);
  };

  return (
    <div className="space-y-16 pb-16">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 py-20 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/20 px-3.5 py-1 text-xs font-semibold text-indigo-200 ring-1 ring-indigo-400/30">
              <Sparkles className="h-3.5 w-3.5" />
              Genetic Algorithm Optimization + LangGraph Grounded AI
            </div>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl">
              Find accommodation that explains <span className="text-indigo-400">why</span> it fits.
            </h1>
            <p className="mt-4 text-base text-slate-300 sm:text-lg">
              Describe your budget, commute, lifestyle, and must-have amenities in plain English. We match Houses, Hotels, Resorts, PGs, and Hostels with transparent fee breakdowns and local area intelligence.
            </p>

            <form onSubmit={handleAiSearch} className="mt-8 flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={nlQuery}
                onChange={(e) => setNlQuery(e.target.value)}
                placeholder="e.g. Quiet PG in Koramangala under 15k with Wi-Fi and meals"
                className="flex-1 rounded-xl border border-white/20 bg-white/10 px-4 py-3.5 text-sm text-white placeholder-slate-300 backdrop-blur focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg hover:bg-indigo-400"
              >
                <Sparkles className="h-4 w-4" /> Match with AI
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              {!user ? (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 shadow hover:bg-indigo-50"
                >
                  <LogIn className="h-4 w-4 text-indigo-600" /> Sign In
                </Link>
              ) : (
                <Link
                  to={dashboardPath}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 shadow hover:bg-indigo-50"
                >
                  <LayoutDashboard className="h-4 w-4 text-indigo-600" /> Open My Dashboard
                </Link>
              )}
              <Link
                to="/search"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
              >
                Explore Properties <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-6 text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> Admin-verified listings
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-indigo-400" /> PostGIS nearby hospitals, transit & colleges
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 5 Accommodation Categories */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-slate-900">Browse All 5 Accommodation Types</h2>
          <Link to="/search" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
            Advanced Search <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {ACCOMMODATION_TYPES.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                to={`/search?type=${item.key}`}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-3 text-sm font-bold text-slate-900">{item.label}</h3>
                <p className="mt-1 text-xs text-slate-500">{item.desc}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Featured Listings */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Verified Properties</h2>
            <p className="text-sm text-slate-500">
              Transparent deposits, taxes, utilities, and verified stay ratings.
            </p>
          </div>
          <Link to="/ai-match" className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
            Run Genetic Optimizer
          </Link>
        </div>

        {isLoading && <LoadingState message="Fetching verified listings..." />}
        {isError && <ErrorState onRetry={() => refetch()} />}
        {!isLoading && !isError && data?.items?.length === 0 && (
          <EmptyState title="No published properties yet" description="Sign in as a landlord or run the seed script." />
        )}
        {data && data.items.length > 0 && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.slice(0, 6).map((prop) => (
              <PropertyCard key={prop.id} property={prop} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
