import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, LogIn, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { rentalApi } from '../services/rentalApi';

export function LoginPage() {
  const { login, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [portal, setPortal] = useState<'user' | 'admin'>(
    searchParams.get('portal') === 'admin' ? 'admin' : 'user'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [forgotMode, setForgotMode] = useState(searchParams.get('forgot') === '1');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [forgotError, setForgotError] = useState('');

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess('');
    setForgotLoading(true);
    try {
      const res = await rentalApi.forgotPassword(forgotEmail.trim());
      setForgotSuccess(res.message);
    } catch (err: any) {
      setForgotError(
        err.response?.data?.detail || 'Could not send reset email. Please verify your email and try again.'
      );
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(email, password);
      if (portal === 'admin' && user.role !== 'admin') {
        await logout();
        setError('This account does not have Administrator privileges.');
        return;
      }
      if (user.role === 'admin') navigate('/dashboard/admin');
      else if (user.role === 'landlord' || user.role === 'property_manager') navigate('/dashboard/landlord');
      else navigate('/dashboard/tenant');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Login failed. Check your credentials and backend connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 sm:p-12 shadow-md">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Welcome Page
        </Link>

        {/* Portal Switcher: User vs Admin Dashboard */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5 mb-8">
          <button
            type="button"
            onClick={() => {
              setPortal('user');
              setError('');
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold transition ${
              portal === 'user'
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LogIn className="h-4 w-4" /> User Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setPortal('admin');
              setError('');
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold transition ${
              portal === 'admin'
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="h-4 w-4" /> Admin Dashboard
          </button>
        </div>

        {forgotMode ? (
          <div>
            <div className="flex items-center gap-2 text-indigo-600 mb-2">
              <KeyRound className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Password Recovery</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">Forgot Password</h1>
            <p className="mt-2 text-sm text-slate-500">
              Enter your registered email address and we will send you a secure link to reset your password.
            </p>

            {forgotSuccess && (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
                {forgotSuccess}
              </div>
            )}
            {forgotError && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-700">
                {forgotError}
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="mt-7 space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-4 py-3.5 text-base focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={forgotLoading}
                className="w-full rounded-xl bg-indigo-600 py-3.5 text-base font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {forgotLoading ? 'Sending Reset Link...' : 'Send Reset Link'}
              </button>
            </form>

            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setForgotError('');
                  setForgotSuccess('');
                }}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600"
              >
                <ArrowLeft className="h-4 w-4" /> Back to Sign In
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 text-indigo-600 mb-2">
              {portal === 'admin' ? <ShieldCheck className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
              <span className="text-xs font-bold uppercase tracking-wider">
                {portal === 'admin' ? 'Admin Governance Login' : 'Secure Sign In'}
              </span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">
              {portal === 'admin' ? 'Admin Dashboard Sign In' : 'Welcome back'}
            </h1>
            <p className="mt-2 text-base text-slate-500">
              {portal === 'admin'
                ? 'Sign in with administrator credentials to moderate listings, users, and audit logs.'
                : 'Sign in to manage matches, bookings, listings, or maintenance.'}
            </p>

            {error && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  {portal === 'admin' ? 'Admin Email' : 'Email'}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-base focus:border-indigo-500 focus:outline-none"
                  placeholder={portal === 'admin' ? 'admin@rentmatch.dev' : 'you@example.com'}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-base focus:border-indigo-500 focus:outline-none"
                  placeholder="••••••••"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-indigo-600 py-3.5 text-base font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {loading
                  ? 'Signing in...'
                  : portal === 'admin'
                    ? 'Sign In to Admin Dashboard'
                    : 'Sign In'}
              </button>
            </form>

            {portal === 'user' && (
              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(true);
                    setForgotEmail(email);
                    setForgotError('');
                    setForgotSuccess('');
                    setError('');
                  }}
                  className="text-sm font-semibold text-indigo-600 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {portal === 'admin' ? (
              <div className="mt-7 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm space-y-2">
                <p className="font-bold text-indigo-950">Administrator Credentials</p>
                <p className="text-indigo-900">
                  Email: <code className="rounded bg-white px-1.5 py-0.5 font-semibold">admin@rentmatch.dev</code>
                  <br />
                  Password: <code className="rounded bg-white px-1.5 py-0.5 font-semibold">AdminPass123!</code>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('admin@rentmatch.dev');
                    setPassword('AdminPass123!');
                    setError('');
                  }}
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Fill Admin Credentials
                </button>
              </div>
            ) : (
              <p className="mt-4 text-center text-sm text-slate-500">
                Don't have an account?{' '}
                <Link to="/register" className="font-semibold text-indigo-600 hover:underline">
                  Register here
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
