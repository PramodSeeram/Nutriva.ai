'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  Dumbbell,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { MuscleAnatomyCard } from '@/components/MuscleAnatomyCard';
import { ExerciseGuideSheet } from '@/components/ExerciseGuideSheet';
import { BottomNav } from '@/components/BottomNav';
import { UnitTogglePill } from '@/components/UnitTogglePill';
import {
  createCustomMachine,
  getProfile,
  listMachines,
  listWorkoutPlans,
  listWorkoutPresets,
  saveWorkoutPlan,
} from '@/lib/api';
import type {
  BodyRegion,
  DayKey,
  GymMachine,
  LoadMode,
  MuscleKey,
  WeightUnit,
  WorkoutPlan,
  WorkoutPlanDay,
  WorkoutPlanExercise,
} from '@/types/nutriva';

const DAYS: { key: DayKey; short: string; full: string }[] = [
  { key: 'mon', short: 'Mon', full: 'Monday' },
  { key: 'tue', short: 'Tue', full: 'Tuesday' },
  { key: 'wed', short: 'Wed', full: 'Wednesday' },
  { key: 'thu', short: 'Thu', full: 'Thursday' },
  { key: 'fri', short: 'Fri', full: 'Friday' },
  { key: 'sat', short: 'Sat', full: 'Saturday' },
  { key: 'sun', short: 'Sun', full: 'Sunday' },
];

const ALL_MUSCLES: MuscleKey[] = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'lats',
  'upper_back',
  'biceps',
  'triceps',
  'core',
  'quads',
  'hamstrings',
  'glutes',
  'adductors',
  'abductors',
  'calves',
  'cardio_system',
];

function getTodayDayKey(): DayKey {
  const idx = new Date().getDay(); // 0=Sun..6=Sat
  const map: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[idx] || 'mon';
}

function normalizeDay(raw: unknown): WorkoutPlanDay {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const exercises = Array.isArray(obj.exercises) ? (obj.exercises as WorkoutPlanExercise[]) : [];
  return {
    title: String(obj.title || obj.label || 'Training Day'),
    focus: typeof obj.focus === 'string' ? obj.focus : undefined,
    is_rest_day: Boolean(obj.is_rest_day ?? obj.is_rest ?? false),
    exercises: exercises.map((ex) => ({
      machine_id: String(ex.machine_id || ''),
      exercise_name: String(ex.exercise_name || ex.machine_id || 'Exercise'),
      target_sets: Number(ex.target_sets || 3),
      target_rep_min: Number(ex.target_rep_min || 8),
      target_rep_max: Number(ex.target_rep_max || 12),
      default_unit: (ex.default_unit === 'lbs' ? 'lbs' : 'kg') as WeightUnit,
      load_mode: (ex.load_mode || 'total_added') as LoadMode,
      include_start_weight: ex.include_start_weight ?? true,
      rest_seconds: Number(ex.rest_seconds ?? 90),
      notes: typeof ex.notes === 'string' ? ex.notes : '',
    })),
  };
}

function normalizePlan(raw: unknown): WorkoutPlan {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawDays = (obj.days && typeof obj.days === 'object' ? obj.days : {}) as Record<
    string,
    unknown
  >;
  const days: Partial<Record<DayKey, WorkoutPlanDay>> = {};
  for (const d of DAYS) {
    if (rawDays[d.key]) {
      days[d.key] = normalizeDay(rawDays[d.key]);
    } else {
      days[d.key] = { title: 'Rest & Recovery', is_rest_day: true, exercises: [] };
    }
  }
  return {
    id: typeof obj.id === 'string' ? obj.id : '',
    name: String(obj.name || 'My Weekly Split'),
    is_active: Boolean(obj.is_active ?? true),
    days,
    guardrail_swaps: Array.isArray(obj.guardrail_swaps)
      ? (obj.guardrail_swaps as string[])
      : [],
  };
}

export default function WorkoutPlanPage() {
  const [todayKey] = useState<DayKey>(() => getTodayDayKey());
  const [selectedDay, setSelectedDay] = useState<DayKey>(() => getTodayDayKey());
  const [machines, setMachines] = useState<GymMachine[]>([]);
  const [guideIdx, setGuideIdx] = useState<number | null>(null);
  const closeGuide = useCallback(() => setGuideIdx(null), []);
  const [presets, setPresets] = useState<WorkoutPlan[]>([]);
  const [jointPainActive, setJointPainActive] = useState(false);
  const [uiMode, setUiMode] = useState<'pro' | 'simple'>('pro');
  const [language, setLanguage] = useState<'en' | 'te' | 'tenglish'>('en');
  const [plan, setPlan] = useState<WorkoutPlan>(() =>
    normalizePlan({ name: 'Custom Weekly Split', is_active: true, days: {} })
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Add Exercise Picker Modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<'all' | BodyRegion>('all');

  // Custom Exercise Modal
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customBrand, setCustomBrand] = useState('Free Weight');
  const [customRegion, setCustomRegion] = useState<BodyRegion>('upper');
  const [customUnit, setCustomUnit] = useState<WeightUnit>('kg');
  const [customLoadMode, setCustomLoadMode] = useState<LoadMode>('total_added');
  const [customPrimary, setCustomPrimary] = useState<MuscleKey[]>(['chest']);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [machinesRes, presetsRes, plansRes, profileRes] = await Promise.all([
        listMachines(),
        listWorkoutPresets(),
        listWorkoutPlans(),
        getProfile().catch(() => null),
      ]);

      const rawMachines = Array.isArray(machinesRes)
        ? machinesRes
        : (machinesRes as unknown as { machines?: GymMachine[] })?.machines || [];
      setMachines(rawMachines);

      const presetsObj = presetsRes as unknown as {
        presets?: unknown[];
        joint_pain_active?: boolean;
      };
      const rawPresets = Array.isArray(presetsRes)
        ? presetsRes
        : presetsObj?.presets || [];
      setPresets(rawPresets.map(normalizePlan));
      setJointPainActive(
        Boolean(presetsObj?.joint_pain_active ?? profileRes?.medical_flags?.joint_pain)
      );
      if (profileRes) {
        setUiMode(profileRes.ui_mode || 'pro');
        setLanguage(profileRes.preferred_language || 'en');
      }

      const plansObj = plansRes as unknown as {
        plans?: unknown[];
        active_plan?: unknown;
      };
      const rawPlans = Array.isArray(plansRes) ? plansRes : plansObj?.plans || [];
      const activeRaw =
        plansObj?.active_plan ||
        rawPlans.find((p) => Boolean((p as Record<string, unknown>)?.is_active)) ||
        rawPlans[0];

      if (activeRaw) {
        setPlan(normalizePlan(activeRaw));
      } else if (rawPresets.length > 0) {
        const firstPreset = normalizePlan(rawPresets[0]);
        setPlan({ ...firstPreset, id: '' });
      }
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to load workout planner data.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const machineMap = useMemo(() => {
    const map = new Map<string, GymMachine>();
    machines.forEach((m) => map.set(m.id, m));
    return map;
  }, [machines]);

  const activeDayData: WorkoutPlanDay = useMemo(() => {
    return (
      plan.days[selectedDay] || {
        title: 'Training Day',
        is_rest_day: false,
        exercises: [],
      }
    );
  }, [plan.days, selectedDay]);

  // Compute live muscle coverage & set volume for selected day
  const dayAnatomy = useMemo(() => {
    const primary = new Set<string>();
    const secondary = new Set<string>();
    const volumeByMuscle: Record<string, number> = {};

    for (const ex of activeDayData.exercises) {
      const m = machineMap.get(ex.machine_id);
      if (!m) continue;
      for (const pm of m.primary_muscles || []) {
        primary.add(pm);
        volumeByMuscle[pm] = (volumeByMuscle[pm] || 0) + (ex.target_sets || 3);
      }
      for (const sm of m.secondary_muscles || []) {
        secondary.add(sm);
        volumeByMuscle[sm] = (volumeByMuscle[sm] || 0) + Math.max(1, Math.floor((ex.target_sets || 3) / 2));
      }
    }
    return {
      primary: Array.from(primary),
      secondary: Array.from(secondary),
      volumeByMuscle,
    };
  }, [activeDayData.exercises, machineMap]);

  const updateDay = (updater: (day: WorkoutPlanDay) => WorkoutPlanDay) => {
    setPlan((prev) => ({
      ...prev,
      days: {
        ...prev.days,
        [selectedDay]: updater(
          prev.days[selectedDay] || { title: 'Training Day', is_rest_day: false, exercises: [] }
        ),
      },
    }));
  };

  const applyPreset = (preset: WorkoutPlan) => {
    setPlan({
      ...preset,
      id: plan.id || '',
      is_active: true,
    });
    setStatusMsg({
      kind: 'ok',
      text: `Loaded "${preset.name}". Review sets or save to activate.`,
    });
  };

  const addExerciseToDay = (machine: GymMachine) => {
    const newEx: WorkoutPlanExercise = {
      machine_id: machine.id,
      exercise_name: machine.name,
      target_sets: machine.load_mode === 'cardio' ? 1 : 3,
      target_rep_min: machine.load_mode === 'cardio' ? 20 : 8,
      target_rep_max: machine.load_mode === 'cardio' ? 30 : 12,
      default_unit: machine.default_unit || 'kg',
      load_mode: machine.load_mode || 'total_added',
      include_start_weight: true,
      rest_seconds: machine.body_region === 'lower' ? 120 : 90,
      notes: '',
    };
    updateDay((d) => ({
      ...d,
      is_rest_day: false,
      title: d.is_rest_day && d.exercises.length === 0 ? `${machine.body_region.toUpperCase()} Focus` : d.title,
      exercises: [...d.exercises, newEx],
    }));
    setPickerOpen(false);
  };

  const moveExercise = (idx: number, dir: -1 | 1) => {
    updateDay((d) => {
      const next = [...d.exercises];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return d;
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...d, exercises: next };
    });
  };

  const removeExercise = (idx: number) => {
    updateDay((d) => ({
      ...d,
      exercises: d.exercises.filter((_, i) => i !== idx),
    }));
  };

  const updateExercise = (idx: number, patch: Partial<WorkoutPlanExercise>) => {
    updateDay((d) => ({
      ...d,
      exercises: d.exercises.map((ex, i) => (i === idx ? { ...ex, ...patch } : ex)),
    }));
  };

  const handleSavePlan = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const savedRes = await saveWorkoutPlan({
        id: plan.id || undefined,
        name: plan.name.trim() || 'My Weekly Split',
        is_active: true,
        days: plan.days,
      });
      const unwrapped = (savedRes as unknown as { plan?: unknown })?.plan || savedRes;
      setPlan(normalizePlan(unwrapped));
      setStatusMsg({ kind: 'ok', text: 'Workout split saved and set active.' });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save workout split.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    const slug = `custom_${customName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')}`;

    const newMachinePayload: Omit<GymMachine, 'is_custom'> = {
      id: slug,
      name: customName.trim(),
      brand: customBrand.trim() || 'Custom',
      body_region: customRegion,
      load_mode: customLoadMode,
      default_unit: customUnit,
      start_weight_lbs: 0,
      start_weight_kg: 0,
      high_impact: false,
      axial_load: false,
      primary_muscles: customPrimary,
      secondary_muscles: [],
    };

    let created: GymMachine = { ...newMachinePayload, is_custom: true };
    try {
      const res = await createCustomMachine(newMachinePayload);
      if (res && res.id) created = res;
    } catch {
      // Backend automatically extracts custom exercises from saved workout plans
    }

    setMachines((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
    addExerciseToDay(created);
    setCustomName('');
    setCustomModalOpen(false);
  };

  const filteredMachines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return machines.filter((m) => {
      if (regionFilter !== 'all' && m.body_region !== regionFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        (m.primary_muscles || []).some((pm) => pm.includes(q))
      );
    });
  }, [machines, searchQuery, regionFilter]);

  return (
    <main className="mx-auto max-w-3xl px-4 pt-5 safe-bottom-nav">
      {/* Header & Sub-nav */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-subtle bg-surface text-ink-secondary hover:text-ink-primary active:scale-[0.97]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
              Workout Split Planner
            </h1>
            <p className="text-xs text-ink-muted">
              Mixed lbs/kg machines, anatomical coverage &amp; clinical guardrails
            </p>
          </div>
        </div>

        <nav aria-label="Workout sections" className="inline-flex rounded-xl border border-subtle bg-surface p-1">
          <Link
            href="/workouts/plan"
            className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-semibold text-accent-onPrimary"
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
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            Progress
          </Link>
        </nav>
      </header>

      {/* Status Alert */}
      {statusMsg ? (
        <div
          role="status"
          aria-live="polite"
          className={`mt-4 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            statusMsg.kind === 'ok'
              ? 'border-accent-success/40 bg-accent-success/15 text-ink-primary'
              : 'border-accent-danger/40 bg-accent-danger/15 text-ink-primary'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Dismiss message"
            className="text-ink-muted hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Joint-Pain Guardrail Banner */}
      {jointPainActive || (plan.guardrail_swaps && plan.guardrail_swaps.length > 0) ? (
        <div className="mt-4 bento-card flex items-start gap-3 border-accent-warning/40 bg-accent-warning/10 p-3.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent-warning" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-accent-warning">Joint-pain guardrail active</p>
            <p className="mt-0.5 text-ink-secondary">
              High-impact running and heavy axial spinal loading are automatically swapped for knee- and spine-friendly alternatives when loading presets.
            </p>
            {plan.guardrail_swaps && plan.guardrail_swaps.length > 0 ? (
              <ul className="mt-1.5 list-disc pl-4 text-[11px] text-ink-muted">
                {plan.guardrail_swaps.slice(0, 4).map((swap, i) => (
                  <li key={i}>{swap}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Preset Loader + Plan Name */}
      <section className="mt-4 bento-card bento-squircle p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-xs text-ink-secondary">
            <span>Active Split Name</span>
            <input
              type="text"
              value={plan.name}
              onChange={(e) => setPlan((p) => ({ ...p, name: e.target.value }))}
              className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 text-sm font-medium text-ink-primary"
            />
          </label>
          <button
            type="button"
            disabled={saving || loading}
            onClick={handleSavePlan}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent-primary px-5 text-sm font-semibold text-accent-onPrimary disabled:opacity-60 active:scale-[0.97] transition-transform duration-150 ease-out"
          >
            <Save className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            {saving ? 'Saving…' : 'Save Active Split'}
          </button>
        </div>

        {presets.length > 0 ? (
          <div className="mt-3 pt-3 border-t border-subtle">
            <p className="text-[11px] font-medium text-ink-muted">1-Tap Preset Templates</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {presets.map((preset) => (
                <button
                  key={preset.id || preset.name}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-subtle bg-elevated px-3 py-1.5 text-xs font-medium text-ink-primary hover:border-accent-primary/50 active:scale-[0.97]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* VoltFit Animated Mon..Sun Capsule Strip */}
      <section aria-label="Weekly schedule day selector" className="mt-4">
        <div className="grid grid-cols-7 gap-1.5">
          {DAYS.map((d) => {
            const dayInfo = plan.days[d.key];
            const isSelected = selectedDay === d.key;
            const isToday = todayKey === d.key;
            const exCount = dayInfo?.exercises?.length || 0;
            const isRest = Boolean(dayInfo?.is_rest_day || exCount === 0);

            return (
              <button
                key={d.key}
                type="button"
                onClick={() => setSelectedDay(d.key)}
                aria-pressed={isSelected}
                className={`relative flex flex-col items-center justify-between rounded-[20px] border py-2.5 px-1 active:scale-[0.96] transition-transform duration-150 ease-out ${
                  isSelected
                    ? 'border-accent-primary/70 bg-elevated text-ink-primary'
                    : 'border-subtle bg-surface text-ink-secondary hover:bg-elevated/60'
                }`}
              >
                <span className="text-[11px] font-medium">{d.short}</span>
                <span className="mt-1 font-mono text-xs font-semibold tabular-nums">
                  {isRest ? 'Rest' : `${exCount}ex`}
                </span>
                <span
                  aria-hidden="true"
                  className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
                    isSelected
                      ? 'bg-accent-primary'
                      : isToday
                        ? 'bg-accent-coral'
                        : !isRest
                          ? 'bg-ink-muted/60'
                          : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Day Header & Muscle Anatomy Live Preview */}
      <div className="mt-4 grid gap-4 md:grid-cols-5">
        <div className="md:col-span-3 space-y-3">
          <div className="bento-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
                <span className="text-xs font-medium text-ink-muted">
                  {DAYS.find((d) => d.key === selectedDay)?.full}
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(activeDayData.is_rest_day)}
                  onChange={(e) =>
                    updateDay((d) => ({ ...d, is_rest_day: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-accent-primary"
                />
                Rest day
              </label>
            </div>

            <input
              type="text"
              aria-label="Day title"
              value={activeDayData.title}
              onChange={(e) => updateDay((d) => ({ ...d, title: e.target.value }))}
              className="mt-2 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 text-sm font-semibold text-ink-primary"
            />

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent-primary px-3.5 text-xs font-semibold text-accent-onPrimary active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                Add machine
              </button>
              <button
                type="button"
                onClick={() => setCustomModalOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3.5 text-xs font-medium text-ink-primary active:scale-[0.97]"
              >
                <Dumbbell className="h-3.5 w-3.5 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
                Custom exercise
              </button>
            </div>
          </div>

          {/* Exercise List */}
          {loading ? (
            <div className="bento-card p-6 text-center text-xs text-ink-muted">
              Loading split configuration…
            </div>
          ) : activeDayData.exercises.length === 0 ? (
            <div className="bento-card p-6 text-center">
              <p className="text-sm font-medium text-ink-secondary">
                {activeDayData.is_rest_day ? 'Scheduled Rest & Recovery Day' : 'No exercises added yet'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Tap &ldquo;Add machine&rdquo; to assign Hammer Strength, Life Fitness, Precor, or custom movements.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeDayData.exercises.map((ex, idx) => (
                <div
                  key={`${ex.machine_id}-${idx}`}
                  className="bento-card p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink-primary break-words">
                        {ex.exercise_name}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted">
                        {machineMap.get(ex.machine_id)?.brand || 'Custom'} · {ex.load_mode}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setGuideIdx(idx)}
                        aria-label={`How to do ${ex.exercise_name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent-primary/40 bg-accent-primary/10 text-accent-primary"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveExercise(idx, -1)}
                        aria-label={`Move ${ex.exercise_name} up`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-elevated text-ink-secondary disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeDayData.exercises.length - 1}
                        onClick={() => moveExercise(idx, 1)}
                        aria-label={`Move ${ex.exercise_name} down`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-elevated text-ink-secondary disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeExercise(idx)}
                        aria-label={`Remove ${ex.exercise_name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-elevated text-ink-muted hover:text-accent-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <UnitTogglePill
                      unit={ex.default_unit}
                      onChange={(nextUnit) => updateExercise(idx, { default_unit: nextUnit })}
                      label={`Default unit for ${ex.exercise_name}`}
                    />

                    <select
                      aria-label={`Load mode for ${ex.exercise_name}`}
                      value={ex.load_mode}
                      onChange={(e) =>
                        updateExercise(idx, { load_mode: e.target.value as LoadMode })
                      }
                      className="h-8 rounded-lg border border-subtle bg-elevated px-2 text-xs text-ink-primary"
                    >
                      <option value="per_side">Per side</option>
                      <option value="total_added">Total added</option>
                      <option value="pin_stack">Pin stack</option>
                      <option value="bodyweight_assist">BW assist</option>
                      <option value="cardio">Cardio</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    <label className="text-[11px] text-ink-muted">
                      Sets
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={ex.target_sets}
                        onChange={(e) =>
                          updateExercise(idx, { target_sets: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-subtle bg-elevated px-2 font-mono text-sm tabular-nums text-ink-primary"
                      />
                    </label>
                    <label className="text-[11px] text-ink-muted">
                      Rep min
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={ex.target_rep_min}
                        onChange={(e) =>
                          updateExercise(idx, { target_rep_min: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-subtle bg-elevated px-2 font-mono text-sm tabular-nums text-ink-primary"
                      />
                    </label>
                    <label className="text-[11px] text-ink-muted">
                      Rep max
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={ex.target_rep_max}
                        onChange={(e) =>
                          updateExercise(idx, { target_rep_max: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-subtle bg-elevated px-2 font-mono text-sm tabular-nums text-ink-primary"
                      />
                    </label>
                    <label className="text-[11px] text-ink-muted">
                      Rest (s)
                      <input
                        type="number"
                        step={15}
                        min={0}
                        max={600}
                        value={ex.rest_seconds}
                        onChange={(e) =>
                          updateExercise(idx, { rest_seconds: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-subtle bg-elevated px-2 font-mono text-sm tabular-nums text-ink-primary"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Live Anatomical Day Coverage */}
        <div className="md:col-span-2">
          <MuscleAnatomyCard
            title="Day Muscle Coverage"
            subtitle={`${activeDayData.exercises.length} exercises · set volume per muscle`}
            primaryMuscles={dayAnatomy.primary}
            secondaryMuscles={dayAnatomy.secondary}
            volumeByMuscle={dayAnatomy.volumeByMuscle}
            compact
            actionSlot={
              <Link
                href={`/workouts/active?day=${selectedDay}`}
                className="mt-1 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-subtle bg-elevated text-xs font-semibold text-ink-primary hover:border-accent-primary/60"
              >
                <Check className="h-4 w-4 text-accent-primary" strokeWidth={2} />
                Start {DAYS.find((d) => d.key === selectedDay)?.short} Workout
              </Link>
            }
          />
        </div>
      </div>

      {/* Add Machine Modal */}
      {pickerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add gym machine or exercise"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 overscroll-contain"
        >
          <div className="sheet-enter bento-card w-full max-w-lg max-h-[85vh] flex flex-col rounded-t-[24px] sm:rounded-[24px] overflow-hidden">
            <div className="flex items-center justify-between border-b border-subtle px-4 py-3.5">
              <h2 className="text-base font-semibold text-ink-primary">Add Machine or Exercise</h2>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close machine picker"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-elevated text-ink-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 border-b border-subtle">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-ink-muted" />
                <input
                  type="search"
                  placeholder="Search Hammer Strength, Life Fitness, Precor…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-11 w-full rounded-xl border border-subtle bg-elevated pl-9 pr-3 text-sm text-ink-primary"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'upper', 'lower', 'cardio', 'mobility'] as const).map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => setRegionFilter(reg)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium capitalize ${
                      regionFilter === reg
                        ? 'border-accent-primary bg-accent-primary text-accent-onPrimary font-semibold'
                        : 'border-subtle bg-elevated text-ink-secondary'
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredMachines.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => addExerciseToDay(m)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-subtle bg-elevated/60 p-3 text-left hover:border-accent-primary/60 active:scale-[0.98]"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink-primary truncate">{m.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                      {m.brand} · {m.default_unit} · {m.load_mode}
                    </p>
                  </div>
                  <Plus className="h-4 w-4 shrink-0 text-accent-primary" />
                </button>
              ))}
              {filteredMachines.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-muted">
                  No matching machines found.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Custom Exercise Modal */}
      {customModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create custom exercise"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overscroll-contain"
        >
          <form
            onSubmit={handleCreateCustomMachine}
            className="bento-card w-full max-w-md rounded-[24px] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink-primary">New Custom Exercise</h2>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                aria-label="Close custom exercise modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-elevated text-ink-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block text-xs text-ink-secondary">
              Exercise name
              <input
                type="text"
                required
                placeholder="Incline Barbell Bench Press…"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 text-sm text-ink-primary"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="text-xs text-ink-secondary">
                Equipment / Brand
                <input
                  type="text"
                  value={customBrand}
                  onChange={(e) => setCustomBrand(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 text-sm text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Region
                <select
                  value={customRegion}
                  onChange={(e) => setCustomRegion(e.target.value as BodyRegion)}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-2.5 text-sm text-ink-primary"
                >
                  <option value="upper">Upper</option>
                  <option value="lower">Lower</option>
                  <option value="cardio">Cardio</option>
                  <option value="mobility">Mobility</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="text-xs text-ink-secondary">
                Default Unit
                <select
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value as WeightUnit)}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-2.5 text-sm text-ink-primary"
                >
                  <option value="kg">kg</option>
                  <option value="lbs">lbs</option>
                </select>
              </label>
              <label className="text-xs text-ink-secondary">
                Load Mode
                <select
                  value={customLoadMode}
                  onChange={(e) => setCustomLoadMode(e.target.value as LoadMode)}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-2.5 text-sm text-ink-primary"
                >
                  <option value="total_added">Total added</option>
                  <option value="per_side">Per side</option>
                  <option value="pin_stack">Pin stack</option>
                  <option value="bodyweight_assist">BW assist</option>
                  <option value="cardio">Cardio</option>
                </select>
              </label>
            </div>

            <div>
              <p className="text-xs text-ink-secondary">Primary target muscles</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {ALL_MUSCLES.map((m) => {
                  const selected = customPrimary.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setCustomPrimary((prev) =>
                          selected ? prev.filter((x) => x !== m) : [...prev, m]
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] capitalize ${
                        selected
                          ? 'border-accent-primary bg-accent-primary text-accent-onPrimary font-semibold'
                          : 'border-subtle bg-elevated text-ink-secondary'
                      }`}
                    >
                      {m.replace(/_/g, ' ')}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-accent-primary text-sm font-semibold text-accent-onPrimary active:scale-[0.97]"
            >
              Add Custom Exercise
            </button>
          </form>
        </div>
      ) : null}
      {(() => {
        const ex = guideIdx != null ? activeDayData.exercises[guideIdx] : undefined;
        return (
          <ExerciseGuideSheet
            machine={ex ? machineMap.get(ex.machine_id) || null : null}
            exerciseName={ex?.exercise_name}
            target={
              ex
                ? { sets: ex.target_sets, repMin: ex.target_rep_min, repMax: ex.target_rep_max, restSeconds: ex.rest_seconds }
                : undefined
            }
            onClose={closeGuide}
          />
        );
      })()}
      <BottomNav mode={uiMode} language={language} />
    </main>
  );
}
