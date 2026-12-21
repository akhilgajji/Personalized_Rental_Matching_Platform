import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronRight,
  Filter,
  Headphones,
  Home,
  Lock,
  Search,
  ShieldCheck,
  User,
  Zap,
} from 'lucide-react';

const HOW_TO_USE_STEPS = [
  {
    step: 1,
    icon: Search,
    title: 'Search Properties',
    description: 'Browse through a wide variety of rental homes.',
  },
  {
    step: 2,
    icon: Filter,
    title: 'Apply Filters',
    description: 'Choose your preferred location, budget and type.',
  },
  {
    step: 3,
    icon: Calendar,
    title: 'Book Property',
    description: 'Schedule a visit or book your favorite home.',
  },
  {
    step: 4,
    icon: Home,
    title: 'Move In',
    description: 'Enjoy your new home!',
  },
];

const KEY_FEATURES = [
  {
    icon: ShieldCheck,
    title: 'Smart Matching',
    description: 'Get personalized property recommendations.',
  },
  {
    icon: Lock,
    title: 'Secure & Reliable',
    description: 'Your data and transactions are always safe.',
  },
  {
    icon: Zap,
    title: 'Quick & Easy Booking',
    description: 'Book your dream home in just a few clicks.',
  },
  {
    icon: Headphones,
    title: '24/7 Support',
    description: "We're here to help anytime, anywhere.",
  },
];

export function WelcomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Top Header */}
      <header className="border-b border-slate-100 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#0B66FF]">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-5.5h-5V21H4a1 1 0 0 1-1-1v-9.5z" />
                <rect x="9.5" y="10.5" width="2" height="2" fill="currentColor" stroke="none" />
                <rect x="12.5" y="10.5" width="2" height="2" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight leading-none">
                <span className="text-slate-900">Rent</span>
                <span className="text-[#0B66FF]">Match</span>
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                Find. Rent. Live Better.
              </p>
            </div>
          </Link>

          <Link
            to="/login"
            className="inline-flex items-center gap-2 rounded-xl border border-blue-400 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-blue-50 hover:border-blue-600 hover:text-[#0B66FF]"
          >
            <User className="h-4 w-4 text-[#0B66FF]" />
            Sign In
          </Link>
        </div>
      </header>

      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#F4F9FF] via-[#DCEEFF] to-[#93C5FD]/60">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 pt-12 pb-20 sm:px-6 lg:grid-cols-12 lg:py-16 lg:pb-24">
          <div className="relative z-10 lg:col-span-6 space-y-4">
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl leading-[1.12]">
              Find Your Perfect <br />
              <span className="text-[#0B66FF]">Rental Home</span>
            </h1>
            <p className="max-w-lg text-sm sm:text-base font-medium text-slate-700 leading-relaxed">
              A personalized rental matching platform to help you find the right property, at the right price, near you.
            </p>
          </div>

          <div className="relative z-10 lg:col-span-6">
            <div className="relative mx-auto max-w-lg overflow-hidden rounded-3xl border-4 border-white/80 shadow-xl bg-sky-100">
              <img
                src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=85"
                alt="Modern luxury rental home"
                className="h-60 sm:h-72 w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-900/20 via-transparent to-transparent" />
            </div>
          </div>
        </div>

        {/* Bottom Curved Blue & White Wave Separator */}
        <svg
          viewBox="0 0 1440 110"
          className="pointer-events-none block w-full h-14 sm:h-20"
          preserveAspectRatio="none"
        >
          <path
            d="M0 30 Q360 100 760 55 T1440 20 L1440 110 L0 110 Z"
            fill="#2563EB"
            fillOpacity="0.85"
          />
          <path
            d="M0 55 Q420 115 840 65 T1440 35 L1440 110 L0 110 Z"
            fill="#FFFFFF"
          />
        </svg>
      </section>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 space-y-14">
        {/* How to Use */}
        <section className="space-y-8">
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center gap-4">
              <span className="hidden sm:block h-px w-24 bg-blue-200" />
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                How to <span className="text-[#0B66FF]">Use</span>
              </h2>
              <span className="hidden sm:block h-px w-24 bg-blue-200" />
            </div>
            <p className="text-sm text-slate-600">
              Follow these simple steps to find your dream home.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_TO_USE_STEPS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div key={item.step} className="relative flex items-stretch">
                  <div className="flex-1 rounded-2xl border border-blue-100 bg-[#EFF6FF]/85 px-5 py-6 text-center shadow-2xs transition hover:border-blue-300 hover:bg-[#EFF6FF]">
                    <div className="mx-auto mb-3 flex h-7 w-7 items-center justify-center rounded-full bg-[#0B66FF] text-xs font-bold text-white shadow-xs">
                      {item.step}
                    </div>
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center text-[#0B66FF]">
                      <Icon className="h-9 w-9 stroke-[2]" />
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">{item.title}</h3>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  {idx < HOW_TO_USE_STEPS.length - 1 && (
                    <div className="hidden lg:flex items-center -mr-3 ml-1 z-10 text-[#0B66FF]">
                      <ChevronRight className="h-5 w-5 stroke-[2.5]" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Key Features */}
        <section className="space-y-8">
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center gap-4">
              <span className="hidden sm:block h-px w-24 bg-blue-200" />
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Key <span className="text-[#0B66FF]">Features</span>
              </h2>
              <span className="hidden sm:block h-px w-24 bg-blue-200" />
            </div>
            <p className="text-sm text-slate-600">
              Everything you need for a hassle-free rental experience.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {KEY_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-blue-100 bg-[#EFF6FF]/85 px-5 py-6 text-center shadow-2xs transition hover:border-blue-300 hover:bg-[#EFF6FF]"
                >
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center text-[#0B66FF]">
                    <Icon className="h-9 w-9 stroke-[2]" />
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900">{feat.title}</h3>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom Navy CTA Banner */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#062863] via-[#0B3984] to-[#0E4CA8] px-6 py-7 text-white shadow-lg sm:px-10">
          <div className="pointer-events-none absolute -right-10 -bottom-10 h-44 w-72 rounded-full bg-blue-500/35 blur-xs" />
          <div className="relative z-10 flex flex-col items-center gap-5 sm:flex-row sm:justify-between">
            <div className="flex items-center gap-5">
              <div className="hidden sm:flex items-center pr-5 border-r border-white/25">
                <svg viewBox="0 0 80 56" className="h-12 w-16 text-white/95" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 48h56M18 48V26l22-14 22 14v22" />
                  <rect x="35" y="32" width="10" height="16" />
                  <rect x="24" y="30" width="6" height="6" />
                  <rect x="50" y="30" width="6" height="6" />
                  <circle cx="11" cy="36" r="5" />
                  <path d="M11 41v7" />
                  <circle cx="69" cy="36" r="5" />
                  <path d="M69 41v7" />
                </svg>
              </div>
              <div className="text-center sm:text-left">
                <h3 className="text-lg sm:text-2xl font-extrabold tracking-tight">
                  Your Dream Rental Home is Just a Click Away!
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-blue-100">
                  Join thousands of happy users who found their perfect home with RentMatch.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
