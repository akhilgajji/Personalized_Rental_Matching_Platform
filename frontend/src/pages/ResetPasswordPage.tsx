import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Lock } from 'lucide-react';
import { rentalApi } from '../services/rentalApi';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [verifying, setVerifying] = useState(true);
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [verifyError, setVerifyError] = useState('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function checkToken() {
      if (!token || token.length < 16) {
        setVerifyError('Missing or invalid password reset token.');
        setVerifying(false);
        return;
      }
      try {
        const res = await rentalApi.verifyResetToken(token);
        if (!cancelled) {
          setVerifiedEmail(res.email);
        }
      } catch (err: any) {
        if (!cancelled) {
          setVerifyError(
            err.response?.data?.detail || 'Invalid or expired password reset link.'
          );
        }
      } finally {
        if (!cancelled) setVerifying(false);
      }
    }
    checkToken();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (newPassword.length < 8) {
      setSubmitError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setSubmitError('Passwords do not match. Please enter the same password in both fields.');
      return;
    }

    setSubmitLoading(true);
    try {
      const res = await rentalApi.resetPassword(token, newPassword);
      setSuccessMsg(res.message);
    } catch (err: any) {
      setSubmitError(
        err.response?.data?.detail || 'Failed to update password. Please request a new reset link.'
      );
    } finally {
      setSubmitLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 sm:p-12 shadow-md">
        <div className="flex items-center gap-2 text-indigo-600 mb-2">
          <KeyRound className="h-5 w-5" />
          <span className="text-xs font-bold uppercase tracking-wider">Reset Password</span>
        </div>

        {verifying ? (
          <div className="py-8 text-center space-y-2">
            <h1 className="text-2xl font-bold text-slate-900">Verifying Reset Link...</h1>
            <p className="text-sm text-slate-500">Please wait while we validate your security token.</p>
          </div>
        ) : verifyError ? (
          <div className="space-y-5">
            <h1 className="text-2xl font-extrabold text-slate-900">Reset Link Unavailable</h1>
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
              <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <span>{verifyError}</span>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/login?forgot=1"
                className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700"
              >
                Request a New Reset Link
              </Link>
              <Link
                to="/login"
                className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to Sign In
              </Link>
            </div>
          </div>
        ) : successMsg ? (
          <div className="space-y-5">
            <h1 className="text-3xl font-extrabold text-slate-900">Password Updated</h1>
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
            <Link
              to="/login"
              className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 py-3.5 text-base font-bold text-white shadow-sm hover:bg-indigo-700"
            >
              Sign In with New Password
            </Link>
          </div>
        ) : (
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900">Create New Password</h1>
            <p className="mt-2 text-sm text-slate-500">
              Resetting password for <strong className="text-slate-800">{verifiedEmail}</strong>.
            </p>

            {submitError && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-700">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  New Password (min 8 characters)
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-4 py-3.5 text-base focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-4 py-3.5 text-base focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitLoading}
                className="w-full rounded-xl bg-indigo-600 py-3.5 text-base font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitLoading ? 'Updating Password...' : 'Update Password'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
