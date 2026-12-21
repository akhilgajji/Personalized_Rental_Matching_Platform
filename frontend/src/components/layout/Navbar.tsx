import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  Compass,
  LogOut,
  Sparkles,
  User as UserIcon,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    navigate('/', { replace: true });
    await logout();
  };

  const dashboardPath =
    user?.role === 'admin'
      ? '/dashboard/admin'
      : user?.role === 'landlord' || user?.role === 'property_manager'
        ? '/dashboard/landlord'
        : '/dashboard/tenant';

  const isAuthPage =
    location.pathname === '/login' ||
    location.pathname === '/register' ||
    location.pathname === '/reset-password';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-slate-900">RentMatch</span>
            <span className="ml-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
              AI
            </span>
          </div>
        </div>

        {!isAuthPage && (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link to="/search" className="flex items-center gap-1.5 hover:text-indigo-600">
              <Compass className="h-4 w-4" /> Explore
            </Link>
            <Link to="/ai-match" className="flex items-center gap-1.5 hover:text-indigo-600">
              <Sparkles className="h-4 w-4 text-indigo-600" /> AI Matcher
            </Link>
            <Link to="/compare" className="hover:text-indigo-600">
              Compare & Negotiate
            </Link>
            {user && (
              <>
                <Link to={dashboardPath} className="hover:text-indigo-600">
                  Dashboard
                </Link>
                <Link to="/maintenance" className="flex items-center gap-1 hover:text-indigo-600">
                  <Wrench className="h-4 w-4" /> Maintenance
                </Link>
              </>
            )}
          </nav>
        )}

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <Link
                to="/notifications"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-indigo-600"
                title="Notifications"
              >
                <Bell className="h-5 w-5" />
              </Link>
              <Link
                to="/profile"
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <UserIcon className="h-4 w-4 text-indigo-600" />
                <span className="hidden sm:inline">{user.name.split(' ')[0]}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                  {user.role.replace('_', ' ')}
                </span>
              </Link>
              <button
                onClick={handleLogout}
                className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            !['/login', '/register', '/discover'].includes(location.pathname) && (
              <Link
                to="/login"
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                Sign In
              </Link>
            )
          )}
        </div>
      </div>
    </header>
  );
}
