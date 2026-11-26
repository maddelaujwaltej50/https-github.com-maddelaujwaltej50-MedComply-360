import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Play,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

type AuthMode = 'signin' | 'register' | 'reset';

export function AuthScreen() {
  const {
    firebaseUser,
    needsEmailVerification,
    resetNotice,
    enterDemoMode,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    requestPasswordReset,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in your Firebase Console (Authentication > Sign-in method). Use "Continue with Google" below for instant access, or enable Email/Password in Firebase Console.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Invalid email address or password. Please verify your credentials or reset your password.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists. Switch to Sign In instead.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters long.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Google sign-in popup was closed before completing authentication.';
    }
    return msg.replace('Firebase: ', '');
  };

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else if (mode === 'register') {
        await registerWithEmail(name, email, password);
        setNotice('Account created. A verification link has been sent to your email address.');
      } else {
        await requestPasswordReset(email);
        setNotice('Password reset instructions have been sent to your email address if an account exists.');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  if (needsEmailVerification && firebaseUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] dark:bg-[#09111E] p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Verify Your Email Address
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{firebaseUser.email}</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            For hospital data security, MedComply 360 requires a verified email address before accessing organization records. Please click the verification link sent to your inbox, then refresh below.
          </p>
          {notice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg p-3">
              {notice}
            </p>
          )}
          {error && (
            <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg p-3">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await refreshAuthUser();
                } catch (err) {
                  setError(formatAuthError(err));
                } finally {
                  setBusy(false);
                }
              }}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0C1F3D] dark:bg-teal-600 rounded-lg hover:opacity-90 transition-opacity cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              I Have Verified My Email
            </button>
            <button
              type="button"
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await resendVerificationEmail();
                  setNotice('Verification email resent. Check your inbox and spam folder.');
                } catch (err) {
                  setError(formatAuthError(err));
                } finally {
                  setBusy(false);
                }
              }}
              disabled={busy}
              className="w-full px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
            >
              Sign Out & Use Another Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F4F7FB] dark:bg-[#09111E]">
      {/* Left institutional navy narrative panel */}
      <div className="lg:col-span-6 xl:col-span-7 bg-[#0C1F3D] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300">
              <Activity className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight">MedComply 360</span>
          </div>

          <div className="mt-14 max-w-xl space-y-6">
            <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-white">
              Hospital Compliance &amp; Biomedical Equipment Operations, Unified.
            </h1>
            <p className="text-slate-300 text-base leading-relaxed">
              Built for multi-specialty hospitals, nursing homes, and diagnostic centres across India to track biomedical equipment lifecycles, AMC/CMC contracts, NABL calibrations, preventive maintenance, breakdown downtime, and NABH audit readiness from one secure workspace.
            </p>

            <div className="pt-4 grid sm:grid-cols-2 gap-5 border-t border-white/10">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-teal-300">Strict Tenant Isolation</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Organization-scoped Firestore security rules and 6-tier role-based access control ensure hospital records remain private.
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-teal-300">Audit-Ready Documentation</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Track 90/60/30/7-day AMC alerts, overdue calibrations, printable QR asset labels, and instant PDF/CSV compliance reports.
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-teal-300">MediAssist AI Operations Copilot</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Query authorized hospital records, draft maintenance reports, and scan equipment labels via camera or voice.
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-teal-300">Zero Patient PII Storage</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Engineered exclusively for biomedical asset management and facility compliance without collecting patient clinical records.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-10 mt-10 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <span>MedComply 360 Healthcare Operations Suite</span>
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            Role-Based Access Control
          </span>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-7 sm:p-8 shadow-sm space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {mode === 'signin'
                ? 'Sign in to your hospital'
                : mode === 'register'
                  ? 'Create staff account'
                  : 'Reset account password'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {mode === 'signin'
                ? 'Access your biomedical registry and compliance workspace.'
                : mode === 'register'
                  ? 'Register to onboard a new hospital or join with an invite code.'
                  : 'Enter your registered email to receive a password reset link.'}
            </p>
          </div>

          {resetNotice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
              {resetNotice}
            </div>
          )}

          {/* Interactive Demo Mode (All Features, No Sign-In Required) */}
          <button
            type="button"
            disabled={busy}
            onClick={enterDemoMode}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#0C1F3D] hover:bg-[#132C54] dark:bg-teal-600 dark:hover:bg-teal-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Launch Interactive Demo Mode (All Features)
          </button>

          {/* Primary Google Sign-In */}
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
            )}
            Continue with Google
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            <span className="shrink-0 mx-3 text-xs text-slate-400">or with email &amp; password</span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed">
              {error}
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
              {notice}
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Dr. Rajesh Sharma"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@hospital.org"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError('');
                        setNotice('');
                      }}
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-600"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'reset' ? (
                <KeyRound className="w-4 h-4" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              {mode === 'signin'
                ? 'Sign In'
                : mode === 'register'
                  ? 'Create Account'
                  : 'Send Reset Link'}
            </button>
          </form>

          <div className="pt-2 text-center text-xs text-slate-500 dark:text-slate-400">
            {mode === 'signin' ? (
              <span>
                New hospital administrator?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                    setNotice('');
                  }}
                  className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </span>
            ) : (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError('');
                    setNotice('');
                  }}
                  className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Back to Sign In
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
