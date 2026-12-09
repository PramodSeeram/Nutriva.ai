'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Bell,
  CheckCircle2,
  LogOut,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  ApiError,
  calculateNutritionPlan,
  getFitbitStatus,
  getProfile,
  setStoredToken,
  startFitbitConnect,
  subscribeWebPush,
  syncFitbitNow,
  updateProfile,
} from '@/lib/api';
import { getSupabaseClient } from '@/lib/supabase';
import { BottomNav } from '@/components/BottomNav';
import { UnitTogglePill } from '@/components/UnitTogglePill';
import type {
  DietType,
  FitbitStatus,
  MedicalFlags,
  PreferredLanguage,
  Profile,
  UiMode,
  WeightUnit,
} from '@/types/nutriva';

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [uiMode, setUiMode] = useState<UiMode>('pro');
  const [language, setLanguage] = useState<PreferredLanguage>('en');
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [verifiedHeightCm, setVerifiedHeightCm] = useState(177.8);
  const [targetWeightKg, setTargetWeightKg] = useState(78.0);
  const [dietType, setDietType] = useState<DietType>('non_veg');
  const [budgetInr, setBudgetInr] = useState(10000);
  const [stepsTarget, setStepsTarget] = useState(9000);
  const [medicalFlags, setMedicalFlags] = useState<MedicalFlags>({
    diabetes: false,
    high_bp: false,
    thyroid: false,
    kidney_issue: false,
    joint_pain: false,
  });

  const [fitbit, setFitbit] = useState<FitbitStatus | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncingFitbit, setSyncingFitbit] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getProfile(), getFitbitStatus()])
      .then(([profRes, fbRes]) => {
        if (!active) return;
        if (profRes.status === 'rejected') {
          if (profRes.reason instanceof ApiError && profRes.reason.status === 401) {
            router.replace('/login');
            return;
          }
          setError('Failed to load settings.');
          return;
        }
        const p = profRes.value;
        setProfile(p);
        setUiMode(p.ui_mode);
        setLanguage(p.preferred_language);
        setUnit(p.preferred_weight_unit);
        setVerifiedHeightCm(p.verified_height_cm);
        setTargetWeightKg(p.target_weight_kg);
        setDietType(p.diet_type);
        setBudgetInr(p.monthly_budget_inr);
        setStepsTarget(p.daily_steps_target);
        setMedicalFlags(p.medical_flags);
        setPushEnabled(Boolean(p.push_subscription));
        document.documentElement.setAttribute(
          'data-ui-mode',
          p.ui_mode === 'simple' ? 'simple' : 'pro'
        );

        if (fbRes.status === 'fulfilled') {
          setFitbit(fbRes.value);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const updated = await updateProfile({
        ui_mode: uiMode,
        preferred_language: language,
        preferred_weight_unit: unit,
        verified_height_cm: verifiedHeightCm,
        target_weight_kg: targetWeightKg,
        diet_type: dietType,
        monthly_budget_inr: budgetInr,
        daily_steps_target: stepsTarget,
        medical_flags: medicalFlags,
      });
      await calculateNutritionPlan({
        verified_height_cm: verifiedHeightCm,
        target_weight_kg: targetWeightKg,
        medical_flags: medicalFlags,
      });
      setProfile(updated);
      document.documentElement.setAttribute('data-ui-mode', uiMode);
      window.localStorage.setItem('nutriva_ui_mode', uiMode);
      setStatusMsg('Settings saved and clinical targets updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConnectFitbit() {
    setError(null);
    try {
      const res = await startFitbitConnect();
      if (res.authorize_url) {
        window.location.href = res.authorize_url;
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : 'Fitbit OAuth is not configured on this server.'
      );
    }
  }

  async function handleSyncFitbit() {
    setSyncingFitbit(true);
    setError(null);
    try {
      await syncFitbitNow();
      const latest = await getFitbitStatus();
      setFitbit(latest);
      setStatusMsg('Fitbit steps, sleep, and resting HR synced.');
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Fitbit sync failed.');
    } finally {
      setSyncingFitbit(false);
    }
  }

  async function handleEnablePush() {
    setError(null);
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      setError('Push notifications are not supported in this browser.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setError('Notification permission was denied.');
        return;
      }
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setError('NEXT_PUBLIC_VAPID_PUBLIC_KEY is not configured yet.');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      await subscribeWebPush(sub.toJSON());
      setPushEnabled(true);
      setStatusMsg('Web Push reminders enabled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enable Web Push.');
    }
  }

  async function handleSignOut() {
    setStoredToken(null);
    window.localStorage.removeItem('nutriva_ui_mode');
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    router.replace('/login');
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-canvas px-4 pt-6 safe-bottom-nav">
        <div className="mx-auto max-w-md space-y-3">
          <div className="h-10 w-40 rounded bg-surface" />
          <div className="h-64 rounded-[22px] bg-surface" />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-md md:max-w-2xl px-4 pt-5 safe-bottom-nav space-y-4">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-ink-muted">
              Preferences & integrations
            </p>
            <h1 className="font-display text-3xl font-semibold text-ink-primary">
              Settings
            </h1>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="btn-press min-h-[40px] rounded-md border border-subtle bg-surface px-3 text-xs font-medium text-ink-secondary flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </header>

        {/* UI Mode, Language & Units */}
        <section className="bento-card p-4 space-y-3.5">
          <h2 className="text-sm font-semibold text-ink-primary">Display & units</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {(['pro', 'simple'] as UiMode[]).map((modeOpt) => {
              const active = uiMode === modeOpt;
              return (
                <button
                  key={modeOpt}
                  type="button"
                  onClick={() => {
                    setUiMode(modeOpt);
                    document.documentElement.setAttribute('data-ui-mode', modeOpt);
                  }}
                  className={`btn-press min-h-[48px] rounded-md border px-3 text-left ${
                    active
                      ? 'border-accent-primary bg-accent-primary text-accent-onPrimary font-semibold'
                      : 'border-subtle bg-elevated text-ink-primary'
                  }`}
                >
                  <p className="text-xs">
                    {modeOpt === 'pro' ? 'Pro Gym Bento' : 'Simple Parents'}
                  </p>
                  <p className="text-[11px] opacity-80">
                    {modeOpt === 'pro' ? 'Dark · Macros & 1RM' : 'Daylight · Big Telugu UI'}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex-1">
              <label htmlFor="set-lang" className="block text-xs text-ink-secondary mb-1">
                Coach language
              </label>
              <select
                id="set-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value as PreferredLanguage)}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
              >
                <option value="en">English</option>
                <option value="te">తెలుగు (Telugu)</option>
                <option value="tenglish">Tenglish</option>
              </select>
            </div>
            <div>
              <span className="block text-xs text-ink-secondary mb-1">Weight unit</span>
              <UnitTogglePill unit={unit} onChange={setUnit} size="md" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="set-height" className="block text-xs text-ink-secondary mb-1">
                Verified height (cm)
              </label>
              <input
                id="set-height"
                type="number"
                step="0.1"
                value={verifiedHeightCm}
                onChange={(e) => setVerifiedHeightCm(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>
            <div>
              <label htmlFor="set-target-wt" className="block text-xs text-ink-secondary mb-1">
                Target weight (kg)
              </label>
              <input
                id="set-target-wt"
                type="number"
                step="0.1"
                value={targetWeightKg}
                onChange={(e) => setTargetWeightKg(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>
            <div>
              <label htmlFor="set-diet" className="block text-xs text-ink-secondary mb-1">
                Diet type
              </label>
              <select
                id="set-diet"
                value={dietType}
                onChange={(e) => setDietType(e.target.value as DietType)}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
              >
                <option value="non_veg">Non-Veg</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="veg">Veg</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-budget" className="block text-xs text-ink-secondary mb-1">
                Budget (₹/mo)
              </label>
              <input
                id="set-budget"
                type="number"
                step="500"
                value={budgetInr}
                onChange={(e) => setBudgetInr(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-steps" className="block text-xs text-ink-secondary mb-1">
              Daily steps goal
            </label>
            <input
              id="set-steps"
              type="number"
              step="500"
              value={stepsTarget}
              onChange={(e) => setStepsTarget(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
            />
          </div>
        </section>

        {/* Medical Guardrails */}
        <section className="bento-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-accent-coral" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink-primary">
              Medical guardrails
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                ['diabetes', 'Diabetes / Sugar'],
                ['high_bp', 'High BP'],
                ['thyroid', 'Thyroid'],
                ['kidney_issue', 'Kidney Issue'],
                ['joint_pain', 'Joint Pain'],
              ] as [keyof MedicalFlags, string][]
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2.5 rounded-md border border-subtle bg-elevated px-3 py-2.5 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={medicalFlags[key]}
                  onChange={(e) =>
                    setMedicalFlags((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="h-5 w-5 accent-[var(--accent-primary)]"
                />
                <span className="text-sm text-ink-primary">{label}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="btn-press w-full min-h-[48px] rounded-md bg-accent-primary text-accent-onPrimary font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Saving…' : 'Save & Recalculate Targets'}</span>
          </button>
        </section>

        {/* Fitbit & Web Push */}
        <section className="bento-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-accent-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink-primary">
                Fitbit Inspire 3 (PKCE)
              </h2>
            </div>
            <span className="font-mono text-xs text-ink-muted">
              {fitbit?.connected ? 'Connected' : 'Not connected'}
            </span>
          </div>

          {fitbit?.last_synced_at && (
            <p className="text-xs font-mono text-ink-muted">
              Last synced: {new Date(fitbit.last_synced_at).toLocaleString()}
            </p>
          )}

          <div className="flex gap-2.5">
            {fitbit?.connected ? (
              <button
                type="button"
                disabled={syncingFitbit}
                onClick={handleSyncFitbit}
                className="btn-press flex-1 min-h-[44px] rounded-md bg-elevated border border-subtle text-xs font-medium text-ink-primary flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{syncingFitbit ? 'Syncing…' : 'Sync Fitbit Now'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectFitbit}
                className="btn-press flex-1 min-h-[44px] rounded-md bg-elevated border border-subtle text-xs font-medium text-ink-primary"
              >
                Connect Fitbit Account
              </button>
            )}
          </div>

          <div className="border-t border-subtle pt-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-accent-voice" aria-hidden="true" />
              <div>
                <p className="text-xs font-medium text-ink-primary">Web Push nudges</p>
                <p className="text-[11px] text-ink-muted">
                  Hydration, protein, and recovery reminders
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleEnablePush}
              className={`btn-press min-h-[40px] rounded-md px-3 text-xs font-semibold ${
                pushEnabled
                  ? 'bg-accent-success/15 border border-accent-success/40 text-accent-success'
                  : 'bg-elevated border border-subtle text-ink-primary'
              }`}
            >
              {pushEnabled ? 'Enabled' : 'Enable'}
            </button>
          </div>
        </section>

        {statusMsg && (
          <div className="bento-card border-accent-success/40 p-3 flex items-center gap-2 text-xs text-accent-success">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{statusMsg}</span>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-accent-danger px-1">
            {error}
          </p>
        )}
      </div>

      <BottomNav mode={uiMode} language={language} />
    </main>
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
