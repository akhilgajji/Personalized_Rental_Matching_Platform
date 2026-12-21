import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Crown,
  LogOut,
  LucideIcon,
  MapPin,
  Menu,
  Search,
  SlidersHorizontal,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { resolveOptionalImageUrl } from '../../utils/format';

export interface RentMatchMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  to: string;
  end?: boolean;
  badge?: number;
  tag?: string;
}

export interface RentMatchSidebarCta {
  title: string;
  subtitle: string;
  buttonLabel: string;
  to: string;
  variant?: 'teal' | 'light';
  icon?: LucideIcon;
}

export function RentMatchShell({
  roleSubtitle,
  brandHomeTo,
  items,
  alertsTo,
  profileTo,
  alertsCount = 0,
  avatarUrl,
  searchPlaceholder = 'Search location, property or area...',
  onSearchSubmit,
  showBudgetFilters = false,
  sidebarCta,
  mainClassName = 'flex-1 p-4 sm:p-7 space-y-6',
  children,
}: {
  roleSubtitle: string;
  brandHomeTo: string;
  items: RentMatchMenuItem[];
  alertsTo: string;
  profileTo: string;
  alertsCount?: number;
  avatarUrl?: string | null;
  searchPlaceholder?: string;
  onSearchSubmit?: (query: string, budgetCap: string) => void;
  showBudgetFilters?: boolean;
  sidebarCta: RentMatchSidebarCta;
  mainClassName?: string;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [budgetCap, setBudgetCap] = useState('25000');
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    navigate('/', { replace: true });
    await logout();
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (onSearchSubmit) {
      onSearchSubmit(searchQuery.trim(), budgetCap);
    } else if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/search');
    }
  };

  const initials = (user?.name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between border-r border-slate-200/80 bg-white px-4 py-5 text-slate-700">
      <div className="space-y-5 overflow-y-auto pr-0.5">
        {/* RentMatch Brand Header */}
        <Link to={brandHomeTo} className="flex items-center gap-2.5 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-cyan-600 text-white shadow-sm">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-5.5h-5V21H4a1 1 0 0 1-1-1v-9.5z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.5l2 2 4-4" />
            </svg>
          </div>
          <div>
            <div className="flex items-baseline gap-0.5">
              <span className="text-lg font-extrabold tracking-tight text-slate-900">Rent</span>
              <span className="text-lg font-extrabold tracking-tight text-teal-600">Match</span>
            </div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {roleSubtitle}
            </p>
          </div>
        </Link>

        {/* Sidebar Navigation Links */}
        <nav className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-[13px] transition ${
                    isActive
                      ? 'bg-gradient-to-r from-teal-50 to-cyan-50/80 font-semibold text-teal-700 border border-teal-100/90 shadow-2xs'
                      : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-teal-600' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.tag ? (
                      <span className="rounded-md bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-2xs shrink-0">
                        {item.tag}
                      </span>
                    ) : item.badge !== undefined && item.badge > 0 ? (
                      <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-2xs shrink-0">
                        {item.badge}
                      </span>
                    ) : isActive ? (
                      <span className="h-2 w-2 rounded-full bg-teal-500 shrink-0" />
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Bottom Promo CTA Card + Logout */}
      <div className="space-y-3 pt-4">
        {sidebarCta.variant === 'light' ? (
          <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-[#F0F7FF] via-[#EBF5FF] to-[#E0F2FE] p-4 text-slate-800 shadow-2xs">
            <div className="flex items-start gap-2.5">
              {sidebarCta.icon && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-teal-600 shadow-2xs">
                  <sidebarCta.icon className="h-4 w-4" />
                </div>
              )}
              <div>
                <p className="text-sm font-bold leading-snug text-slate-900">{sidebarCta.title}</p>
                <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
                  {sidebarCta.subtitle}
                </p>
              </div>
            </div>
            <Link
              to={sidebarCta.to}
              onClick={() => setMobileOpen(false)}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-bold text-teal-700 shadow-2xs transition hover:bg-sky-50"
            >
              {sidebarCta.buttonLabel} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-800 via-teal-800 to-cyan-700 p-4 text-white shadow-md">
            <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/10" />
            <p className="relative text-sm font-bold leading-snug">{sidebarCta.title}</p>
            <p className="relative mt-1 text-[11px] text-teal-100 leading-relaxed">
              {sidebarCta.subtitle}
            </p>
            <Link
              to={sidebarCta.to}
              onClick={() => setMobileOpen(false)}
              className="relative mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-teal-800 shadow-xs transition hover:bg-teal-50"
            >
              {sidebarCta.buttonLabel} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        <div className="border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold text-slate-600 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <LogOut className="h-4 w-4" /> Log Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F8FB]">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 h-full shadow-2xl">{SidebarContent}</div>
          <div
            className="flex-1 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="absolute right-4 top-4 rounded-full bg-white p-2 text-slate-800 shadow"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur px-4 py-3 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>

              <form onSubmit={handleSearch} className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-10 pr-9 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none"
                />
                <MapPin className="h-4 w-4 text-teal-600 absolute right-3 top-1/2 -translate-y-1/2" />
              </form>

              {showBudgetFilters && (
                <div className="hidden md:flex items-center gap-2">
                  <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs">
                    <Wallet className="h-3.5 w-3.5 text-slate-400" />
                    <span>Budget:</span>
                    <select
                      value={budgetCap}
                      onChange={(e) => setBudgetCap(e.target.value)}
                      className="bg-transparent font-bold text-slate-900 focus:outline-none cursor-pointer"
                    >
                      <option value="15000">₹15,000</option>
                      <option value="25000">₹25,000</option>
                      <option value="40000">₹40,000</option>
                      <option value="75000">₹75,000</option>
                    </select>
                  </label>

                  <Link
                    to="/search"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:border-teal-300 hover:text-teal-700"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
                  </Link>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <Link
                to={alertsTo}
                className="relative rounded-full border border-slate-200 bg-white p-2 text-slate-600 hover:border-teal-300 hover:text-teal-700"
                title="Smart Alerts"
              >
                <Bell className="h-4 w-4" />
                {alertsCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-orange-500 ring-2 ring-white" />
                )}
              </Link>

              <Link
                to={profileTo}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 hover:border-teal-300"
              >
                <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-teal-600 to-cyan-600 text-[11px] font-bold text-white">
                  {resolveOptionalImageUrl(avatarUrl ?? user?.profile_photo) ? (
                    <img
                      src={resolveOptionalImageUrl(avatarUrl ?? user?.profile_photo)!}
                      alt={user?.name || 'Profile'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials || <UserIcon className="h-3.5 w-3.5" />
                  )}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <p className="text-xs font-bold text-slate-900">{user?.name || 'Account'}</p>
                  <p className="text-[10px] font-medium text-slate-500">{roleSubtitle}</p>
                </div>
              </Link>

              <span className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-xl border border-teal-100 bg-teal-50 text-teal-700">
                <Crown className="h-4 w-4" />
              </span>
            </div>
          </div>
        </header>

        <main className={mainClassName}>{children}</main>
      </div>
    </div>
  );
}
