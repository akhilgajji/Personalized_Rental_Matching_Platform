import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  Compass,
  LogOut,
  LucideIcon,
  Menu,
  Search,
  Sparkles,
  User as UserIcon,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';

export interface DashboardMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  to?: string;
  end?: boolean;
  badge?: number;
}

export function DashboardShell({
  title,
  subtitle,
  roleLabel,
  items,
  activeId,
  onSelect,
  headerActions,
  alertsPath = '/notifications',
  profilePath = '/profile',
  children,
}: {
  title: string;
  subtitle: string;
  roleLabel: string;
  items: DashboardMenuItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
  headerActions?: React.ReactNode;
  alertsPath?: string;
  profilePath?: string;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    navigate('/', { replace: true });
    await logout();
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/ai-match?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/search');
    }
  };

  const activeItem = items.find((i) => i.id === activeId);

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 text-white p-4">
      <div className="space-y-6 overflow-y-auto">
        {/* Brand Header */}
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-md">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-extrabold tracking-tight text-white">RentMatch</span>
              <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-200">
                AI
              </span>
            </div>
            <p className="text-[10px] font-medium text-indigo-300 uppercase tracking-wider">
              {roleLabel}
            </p>
          </div>
        </div>

        {/* Main Dashboard Sections */}
        <nav className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            if (item.to) {
              return (
                <NavLink
                  key={item.id}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-900/40'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex items-center gap-3">
                        <Icon className={`h-4 w-4 ${isActive ? 'text-white' : 'text-indigo-300'}`} />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isActive ? 'bg-white/25 text-white' : 'bg-white/10 text-indigo-200'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            }

            const active = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect?.(item.id);
                  setMobileOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-900/40'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-indigo-300'}`} />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/25 text-white' : 'bg-white/10 text-indigo-200'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Platform Shortcuts */}
        <div className="border-t border-white/10 pt-4 space-y-1">
          <Link
            to="/discover"
            className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <Compass className="h-4 w-4 text-indigo-300" /> Explore Listings
          </Link>
          <Link
            to="/ai-match"
            className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <Sparkles className="h-4 w-4 text-indigo-300" /> AI Matcher
          </Link>
          <Link
            to={alertsPath}
            className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <Bell className="h-4 w-4 text-indigo-300" /> Notifications
          </Link>
          <Link
            to={profilePath}
            className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <UserIcon className="h-4 w-4 text-indigo-300" /> Profile
          </Link>
          <Link
            to="/maintenance"
            className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <Wrench className="h-4 w-4 text-indigo-300" /> Support & Maintenance
          </Link>
        </div>
      </div>

      {/* Bottom Logout Action */}
      <div className="border-t border-white/10 pt-3 mt-4">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-rose-300 transition hover:bg-rose-500/15 hover:text-rose-200"
        >
          <LogOut className="h-4 w-4" /> Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-100">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 h-full shadow-2xl">{SidebarContent}</div>
          <div
            className="flex-1 bg-slate-900/50 backdrop-blur-xs"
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
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur px-4 py-3 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>

              <form onSubmit={handleSearch} className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search properties, localities, or ask AI..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </form>
            </div>

            <div className="flex items-center gap-3">
              <Link
                to={alertsPath}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                title="Notifications"
              >
                <Bell className="h-5 w-5" />
              </Link>
              <Link
                to={profilePath}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <UserIcon className="h-4 w-4 text-indigo-600" />
                <span className="hidden sm:inline">{user?.name || 'Account'}</span>
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                  {roleLabel}
                </span>
              </Link>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-indigo-50 via-white to-slate-50 border border-indigo-100 px-6 py-5 shadow-xs">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                {title}
              </p>
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl mt-0.5">
                {activeItem?.label || title}
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
            </div>
            {headerActions && <div className="flex flex-wrap gap-2">{headerActions}</div>}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
