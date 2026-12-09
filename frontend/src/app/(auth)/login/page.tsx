'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import {
  ApiError,
  createInviteSession,
  getProfile,
  setStoredToken,
  verifyInviteCode,
} from '@/lib/api';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

export default function LoginPage() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [inviteVerified, setInviteVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerifyInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!inviteCode.trim()) {
      setError('Enter the family invite code to continue.');
      return;
    }
    setLoading(true);
    try {
      const res = await verifyInviteCode(inviteCode.trim());
      if (!res.valid) {
        setError(res.message || 'Invite code is not valid.');
        return;
      }
      setInviteVerified(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : 'Could not reach the backend server to verify invite code.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      if (isSupabaseConfigured && supabase && password.trim()) {
        const { data, error: sbErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password.trim(),
        });
        if (sbErr || !data.session?.access_token) {
          throw new Error(sbErr?.message || 'Supabase sign-in failed.');
        }
        setStoredToken(data.session.access_token);
      } else {
        await createInviteSession({
          invite_code: inviteCode.trim(),
          email: email.trim(),
          full_name: fullName.trim() || undefined,
        });
      }

      const profile = await getProfile();
      document.documentElement.setAttribute(
        'data-ui-mode',
        profile.ui_mode === 'simple' ? 'simple' : 'pro'
      );
      window.localStorage.setItem('nutriva_ui_mode', profile.ui_mode);

      if (!profile.full_name || profile.full_name === email.split('@')[0]) {
        router.push('/onboarding');
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : 'Unable to sign in.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-canvas flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-5">
        <header className="space-y-2 px-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-subtle bg-elevated px-3 py-1 text-xs font-medium text-ink-secondary">
            <ShieldCheck className="w-3.5 h-3.5 text-accent-primary" aria-hidden="true" />
            <span>Private family health workspace</span>
          </div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink-primary">
            Nutriva.ai
          </h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            Precision Indian nutrition, mixed lbs/kg gym logging, and Telugu-first family voice coaching.
          </p>
        </header>

        {!inviteVerified ? (
          <form onSubmit={handleVerifyInvite} className="bento-card p-5 space-y-4">
            <div className="space-y-1">
              <label
                htmlFor="invite-code"
                className="block text-sm font-medium text-ink-primary"
              >
                Family invite code
              </label>
              <p className="text-xs text-ink-muted">
                Protects shared Azure OpenAI and Speech credits for invited family members only.
              </p>
            </div>

            <div className="relative">
              <KeyRound
                className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="invite-code"
                type="password"
                autoComplete="one-time-code"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Enter invite code"
                className="w-full min-h-[48px] rounded-md border border-subtle bg-elevated pl-10 pr-4 text-ink-primary placeholder:text-ink-muted"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs text-accent-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-press w-full min-h-[48px] rounded-md bg-accent-primary text-accent-onPrimary font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{loading ? 'Checking code…' : 'Verify invite'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignIn} className="bento-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-ink-primary">
                Sign in to your profile
              </span>
              <span className="text-xs font-mono text-accent-success">
                Invite verified
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="login-name"
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  Display name
                </label>
                <input
                  id="login-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-[48px] rounded-md border border-subtle bg-elevated px-3.5 text-ink-primary placeholder:text-ink-muted"
                />
              </div>

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@family.local"
                  className="w-full min-h-[48px] rounded-md border border-subtle bg-elevated px-3.5 text-ink-primary placeholder:text-ink-muted"
                />
              </div>

              {isSupabaseConfigured && (
                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Password (optional if using local invite session)
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full min-h-[48px] rounded-md border border-subtle bg-elevated px-3.5 text-ink-primary placeholder:text-ink-muted"
                  />
                </div>
              )}
            </div>

            {error && (
              <p role="alert" className="text-xs text-accent-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-press w-full min-h-[48px] rounded-md bg-accent-primary text-accent-onPrimary font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{loading ? 'Signing in…' : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
