'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarClock, Dumbbell, Trophy } from 'lucide-react';
import { ExerciseProgressChart } from '@/components/ExerciseProgressChart';
import { BottomNav } from '@/components/BottomNav';
import { MuscleAnatomyCard } from '@/components/MuscleAnatomyCard';
import { UnitTogglePill } from '@/components/UnitTogglePill';
import {
  getExerciseProgress,
  getProfile,
  getRecoveryBanner,
  listWorkoutSessions,
  listMachines,
} from '@/lib/api';
import { convertWeight } from '@/lib/units';
import type {
  ExerciseProgressPoint,
  ExerciseProgressResponse,
  GymMachine,
  OverloadRecommendation,
  RecoveryBannerResponse,
  WeightUnit,
} from '@/types/nutriva';

function formatSessionDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export default function WorkoutProgressPage() {
  const [machines, setMachines] = useState<GymMachine[]>([]);
  const [selectedMachineId, setSelectedMachineId] = useState<string>('');
  const [unit, setUnit] = useState<WeightUnit>('lbs');
  const [uiMode, setUiMode] = useState<'pro' | 'simple'>('pro');
  const [language, setLanguage] = useState<'en' | 'te' | 'tenglish'>('en');
  const [progress, setProgress] = useState<ExerciseProgressResponse | null>(null);
  const [recoveryBanner, setRecoveryBanner] = useState<RecoveryBannerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [machinesRes, profileRes, recRes, recentRes] = await Promise.all([
          listMachines(),
          getProfile().catch(() => null),
          getRecoveryBanner().catch(() => null),
          listWorkoutSessions(1).catch(() => []),
        ]);
        if (cancelled) return;
        const list = Array.isArray(machinesRes)
          ? machinesRes
          : (machinesRes as unknown as { machines?: GymMachine[] })?.machines || [];
        setMachines(list);
        if (profileRes?.preferred_weight_unit) {
          setUnit(profileRes.preferred_weight_unit);
        }
        if (profileRes) {
          setUiMode(profileRes.ui_mode || 'pro');
          setLanguage(profileRes.preferred_language || 'en');
        }
        if (recRes) setRecoveryBanner(recRes);
        // Open on the last exercise actually trained so the charts have data.
        const lastTrained = recentRes[0]?.machine_id;
        const initial = list.find((m) => m.id === lastTrained) || list[0];
        if (initial) {
          setSelectedMachineId(initial.id);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load machines.');
        }
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadProgress = useCallback(async (machineId: string) => {
    if (!machineId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getExerciseProgress(machineId);
      setProgress(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load exercise progress.');
      setProgress(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedMachineId) {
      loadProgress(selectedMachineId);
    }
  }, [selectedMachineId, loadProgress]);

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) || progress?.machine || null,
    [machines, selectedMachineId, progress]
  );

  // Normalize backend progress response (`series` vs `history`, `best_set_weight_kg` vs `all_time_best_weight_kg`)
  const normalizedPoints: ExerciseProgressPoint[] = useMemo(() => {
    if (!progress) return [];
    const raw = progress as unknown as {
      series?: ExerciseProgressPoint[];
      history?: ExerciseProgressPoint[];
    };
    const arr = Array.isArray(raw.history) ? raw.history : Array.isArray(raw.series) ? raw.series : [];
    return arr.map((pt) => ({
      ...pt,
      date: pt.date || pt.logged_at,
    }));
  }, [progress]);

  const best1rmKg = useMemo(() => {
    const raw = progress as unknown as {
      all_time_best_1rm_kg?: number;
      estimated_1rm_kg?: number;
    };
    return raw?.all_time_best_1rm_kg ?? raw?.estimated_1rm_kg ?? 0;
  }, [progress]);

  const bestWeightKg = useMemo(() => {
    const raw = progress as unknown as {
      all_time_best_weight_kg?: number;
      best_set_weight_kg?: number;
    };
    return raw?.all_time_best_weight_kg ?? raw?.best_set_weight_kg ?? 0;
  }, [progress]);

  const totalVolumeKg = useMemo(() => {
    const raw = progress as unknown as {
      all_time_best_volume_kg?: number;
      total_volume_kg?: number;
    };
    return raw?.all_time_best_volume_kg ?? raw?.total_volume_kg ?? 0;
  }, [progress]);

  const overload: OverloadRecommendation | null = progress?.overload_recommendation || null;

  const formCue = useMemo(() => {
    if (!selectedMachine) return null;
    const raw = selectedMachine as GymMachine & { form_cue?: string };
    return raw.form_cue || selectedMachine.notes || null;
  }, [selectedMachine]);

  const reversedHistory = useMemo(
    () =>
      [...normalizedPoints].sort(
        (a, b) => new Date(b.logged_at).getTime() - new Date(a.logged_at).getTime()
      ),
    [normalizedPoints]
  );

  return (
    <main className="mx-auto max-w-3xl px-4 pt-5 safe-bottom-nav">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-subtle bg-surface text-ink-secondary"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
              Strength Progress &amp; 1RM
            </h1>
            <p className="text-xs text-ink-muted">
              Instant lbs/kg conversion across mixed gym sessions
            </p>
          </div>
        </div>

        <nav aria-label="Workout sections" className="inline-flex rounded-xl border border-subtle bg-surface p-1">
          <Link
            href="/workouts/plan"
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            Plan
          </Link>
          <Link
            href="/workouts/active"
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            Active
          </Link>
          <Link
            href="/workouts/progress"
            className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-semibold text-accent-onPrimary"
          >
            Progress
          </Link>
        </nav>
      </header>

      {/* Machine Selector + Unit Toggle */}
      <section className="mt-4 bento-card p-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <label className="flex-1 text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Dumbbell className="h-3.5 w-3.5 text-accent-primary" aria-hidden="true" />
            Select machine or exercise
          </span>
          <select
            value={selectedMachineId}
            onChange={(e) => setSelectedMachineId(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 text-sm font-medium text-ink-primary"
          >
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.brand})
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className="text-xs text-ink-muted">Display unit</span>
          <UnitTogglePill unit={unit} onChange={setUnit} size="md" />
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-accent-danger/40 bg-accent-danger/15 p-3.5 text-xs text-ink-primary"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* PR Summary Bento Stats */}
      <section className="mt-4 grid grid-cols-3 gap-3">
        <div className="bento-card p-3.5">
          <p className="text-[11px] text-ink-muted">Best Est. 1RM</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {convertWeight(best1rmKg, 'kg', unit, 1).toFixed(1)}
            <span className="ml-1 font-mono text-xs font-normal text-ink-muted">{unit}</span>
          </p>
        </div>
        <div className="bento-card p-3.5">
          <p className="text-[11px] text-ink-muted">Heaviest Set</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {convertWeight(bestWeightKg, 'kg', unit, 1).toFixed(1)}
            <span className="ml-1 font-mono text-xs font-normal text-ink-muted">{unit}</span>
          </p>
        </div>
        <div className="bento-card p-3.5">
          <p className="text-[11px] text-ink-muted">Total Volume</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {Math.round(convertWeight(totalVolumeKg, 'kg', unit, 0)).toLocaleString('en-IN')}
            <span className="ml-1 font-mono text-xs font-normal text-ink-muted">{unit}</span>
          </p>
        </div>
      </section>

      {/* Charts + Overload + Sleep Override */}
      <div className="mt-4">
        {loading ? (
          <div className="bento-card p-8 text-center text-xs text-ink-muted">
            Loading strength progression…
          </div>
        ) : (
          <ExerciseProgressChart
            points={normalizedPoints}
            unit={unit}
            overload={overload}
            sleepBanner={recoveryBanner}
          />
        )}
      </div>

      {/* Machine Anatomy Card */}
      {selectedMachine ? (
        <div className="mt-4">
          <MuscleAnatomyCard
            title={selectedMachine.name}
            subtitle={`${selectedMachine.brand} · ${selectedMachine.load_mode}`}
            primaryMuscles={selectedMachine.primary_muscles || []}
            secondaryMuscles={selectedMachine.secondary_muscles || []}
            formCue={formCue}
            compact
          />
        </div>
      ) : null}

      {/* Dated Set-by-Set History */}
      <section aria-label="Dated session history" className="mt-4 space-y-2.5">
        <div className="flex items-center gap-2 px-1">
          <CalendarClock className="h-4 w-4 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink-primary">Session-by-Session History</h2>
        </div>

        {reversedHistory.length === 0 ? (
          <div className="bento-card p-5 text-center text-xs text-ink-muted">
            No dated set logs yet for this machine.
          </div>
        ) : (
          reversedHistory.map((pt, idx) => (
            <div key={`${pt.logged_at}-${idx}`} className="bento-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-ink-primary">
                    {formatSessionDate(pt.logged_at || pt.date)}
                  </span>
                  {pt.is_pr ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent-success/20 px-2 py-0.5 text-[11px] font-semibold text-accent-success">
                      <Trophy className="h-3 w-3" aria-hidden="true" />
                      PR
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  Est 1RM: {convertWeight(pt.estimated_1rm_kg, 'kg', unit, 1).toFixed(1)} {unit}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {(pt.sets || []).map((s, sIdx) => {
                  const displayW =
                    typeof s.total_effective_kg === 'number' && s.total_effective_kg > 0
                      ? convertWeight(s.total_effective_kg, 'kg', unit, 1)
                      : convertWeight(s.entered_weight, s.entered_unit, unit, 1);
                  return (
                    <span
                      key={sIdx}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs tabular-nums ${
                        s.set_type === 'warmup'
                          ? 'border-subtle bg-elevated/40 text-ink-muted'
                          : s.is_pr
                            ? 'border-accent-success/50 bg-accent-success/15 text-ink-primary'
                            : 'border-subtle bg-elevated text-ink-secondary'
                      }`}
                    >
                      <span>{s.set_type === 'warmup' ? 'W' : `#${s.set_number}`}</span>
                      <span className="font-semibold text-ink-primary">
                        {displayW.toFixed(1)} {unit} × {s.reps}
                      </span>
                      {s.entered_unit !== unit ? (
                        <span className="text-[10px] text-ink-muted">
                          ({s.entered_weight} {s.entered_unit})
                        </span>
                      ) : null}
                    </span>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </section>
      <BottomNav mode={uiMode} language={language} />
    </main>
  );
}
