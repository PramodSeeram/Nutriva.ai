'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Dumbbell,
  MoonStar,
  Plus,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  ExerciseSetLoggerCard,
  type EditableSetRow,
} from '@/components/ExerciseSetLoggerCard';
import { MuscleAnatomyCard } from '@/components/MuscleAnatomyCard';
import { ExerciseGuideSheet } from '@/components/ExerciseGuideSheet';
import { dayKeyFor, dayTitle, estimateSessionMinutes } from '@/lib/workoutPlan';
import { BottomNav } from '@/components/BottomNav';
import { RestTimerBar } from '@/components/RestTimerBar';
import { VoiceRecorderButton } from '@/components/VoiceRecorderButton';
import {
  getProfile,
  getRecoveryBanner,
  listMachines,
  listWorkoutPlans,
  listWorkoutPresets,
  listWorkoutSessions,
  logWorkoutSession,
  voiceChat,
} from '@/lib/api';
import type {
  CardioMetrics,
  DayKey,
  GymMachine,
  LoadMode,
  PreferredLanguage,
  RecoveryBannerResponse,
  WeightUnit,
  WorkoutLog,
  WorkoutPlan,
  WorkoutPlanDay,
  WorkoutPlanExercise,
  WorkoutSet,
  WorkoutSetType,
} from '@/types/nutriva';

const DAYS: { key: DayKey; short: string }[] = [
  { key: 'mon', short: 'Mon' },
  { key: 'tue', short: 'Tue' },
  { key: 'wed', short: 'Wed' },
  { key: 'thu', short: 'Thu' },
  { key: 'fri', short: 'Fri' },
  { key: 'sat', short: 'Sat' },
  { key: 'sun', short: 'Sun' },
];

interface ActiveWorkoutItem {
  key: string;
  machine: GymMachine;
  exerciseName: string;
  defaultUnit: WeightUnit;
  includeStartWeight: boolean;
  targetSets: number;
  targetRepMin: number;
  targetRepMax: number;
  restSeconds: number;
  notes?: string;
  voiceSets?: EditableSetRow[];
}

function parseSpokenSetsLocally(
  transcript: string,
  machines: GymMachine[],
  fallbackUnit: WeightUnit
): {
  machine?: GymMachine;
  sets?: EditableSetRow[];
} {
  const lower = transcript.toLowerCase();
  const matchedMachine = machines.find((m) => {
    const tokens = m.name.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    return (
      lower.includes(m.name.toLowerCase()) ||
      lower.includes(m.id.replace(/_/g, ' ')) ||
      tokens.filter((t) => lower.includes(t)).length >= Math.min(2, tokens.length)
    );
  });

  const setsMatch = lower.match(/(\d+)\s*sets?/);
  const repsMatch = lower.match(/(\d+)\s*(?:reps?|of\s+(\d+))/);
  const weightMatch = lower.match(/(\d+(?:\.\d+)?)\s*(lbs?|pounds?|kg|kilos?)/);

  const count = setsMatch ? Math.min(10, Math.max(1, Number(setsMatch[1]))) : 3;
  const reps = repsMatch ? Number(repsMatch[2] || repsMatch[1]) : 10;
  const weight = weightMatch ? Number(weightMatch[1]) : 0;
  const unit: WeightUnit = weightMatch
    ? weightMatch[2].startsWith('lb') || weightMatch[2].startsWith('pound')
      ? 'lbs'
      : 'kg'
    : matchedMachine?.default_unit || fallbackUnit;

  if (!matchedMachine && weight === 0) {
    return {};
  }

  return {
    machine: matchedMachine,
    sets: Array.from({ length: count }, (_, idx) => ({
      set_number: idx + 1,
      set_type: 'working' as WorkoutSetType,
      entered_weight: weight,
      entered_unit: unit,
      reps,
      rpe: null,
      completed: false,
      is_pr: false,
    })),
  };
}

export default function ActiveWorkoutPage() {
  // null until mounted: the page is prerendered, so "today" must come from the device clock.
  const [selectedDay, setSelectedDay] = useState<DayKey | null>(null);
  const [uiMode, setUiMode] = useState<'pro' | 'simple'>('pro');
  const [language, setLanguage] = useState<PreferredLanguage>('en');
  const [defaultUnit, setDefaultUnit] = useState<WeightUnit>('lbs');
  const [planId, setPlanId] = useState<string | null>(null);
  const [planName, setPlanName] = useState<string>('Today’s Session');
  const [machines, setMachines] = useState<GymMachine[]>([]);
  const [items, setItems] = useState<ActiveWorkoutItem[]>([]);
  const [focusedItemKey, setFocusedItemKey] = useState<string | null>(null);
  const [guideItemKey, setGuideItemKey] = useState<string | null>(null);
  const [dayBrief, setDayBrief] = useState<{ title: string; minutes: number } | null>(null);
  const [recentSessions, setRecentSessions] = useState<WorkoutLog[]>([]);
  const [recoveryBanner, setRecoveryBanner] = useState<RecoveryBannerResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [prsByKey, setPrsByKey] = useState<Record<string, string[]>>({});
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Ad-hoc machine picker
  const [adhocOpen, setAdhocOpen] = useState(false);
  const [adhocSearch, setAdhocSearch] = useState('');

  // Floating Rest Timer state
  const [timerVisible, setTimerVisible] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(90);
  const [timerResetToken, setTimerResetToken] = useState(0);

  // Voice quick-fill
  const [voiceQuickText, setVoiceQuickText] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);

  const loadWorkoutContext = useCallback(async (dayKey: DayKey) => {
    setLoading(true);
    try {
      const [machinesRes, plansRes, presetsRes, sessionsRes, profileRes, recRes] =
        await Promise.all([
          listMachines(),
          listWorkoutPlans().catch(() => null),
          listWorkoutPresets().catch(() => null),
          listWorkoutSessions(60).catch(() => []),
          getProfile().catch(() => null),
          getRecoveryBanner().catch(() => null),
        ]);

      if (profileRes) {
        setUiMode(profileRes.ui_mode || 'pro');
        setLanguage(profileRes.preferred_language || 'en');
        setDefaultUnit(profileRes.preferred_weight_unit || 'lbs');
      }
      if (recRes) {
        setRecoveryBanner(recRes);
      }

      const machineList = Array.isArray(machinesRes)
        ? machinesRes
        : (machinesRes as unknown as { machines?: GymMachine[] })?.machines || [];
      setMachines(machineList);
      const machineMap = new Map(machineList.map((m) => [m.id, m]));

      const sessionsList = Array.isArray(sessionsRes)
        ? sessionsRes
        : (sessionsRes as unknown as { sessions?: WorkoutLog[] })?.sessions || [];
      setRecentSessions(sessionsList);

      const plansObj = plansRes as unknown as {
        plans?: WorkoutPlan[];
        active_plan?: WorkoutPlan | null;
      };
      const presetsObj = presetsRes as unknown as { presets?: WorkoutPlan[] };
      const rawPlans = Array.isArray(plansRes) ? plansRes : plansObj?.plans || [];
      const rawPresets = Array.isArray(presetsRes) ? presetsRes : presetsObj?.presets || [];

      const activePlan =
        plansObj?.active_plan ||
        rawPlans.find((p) => p.is_active) ||
        rawPlans[0] ||
        rawPresets[0] ||
        null;

      if (activePlan) {
        setPlanId(activePlan.id || null);
        setPlanName(activePlan.name || 'Active Split');
        const rawDay = activePlan.days?.[dayKey] as
          | (Record<string, unknown> & { exercises?: WorkoutPlanExercise[] })
          | undefined;
        const dayExercises = Array.isArray(rawDay?.exercises) ? rawDay.exercises : [];
        setDayBrief({ title: dayTitle(rawDay as WorkoutPlanDay | undefined), minutes: estimateSessionMinutes(dayExercises) });

        const built: ActiveWorkoutItem[] = dayExercises.map((ex, idx) => {
          const machine = machineMap.get(ex.machine_id) || {
            id: ex.machine_id,
            name: ex.exercise_name,
            brand: 'Custom',
            default_unit: ex.default_unit || 'kg',
            load_mode: ex.load_mode || 'total_added',
            start_weight_lbs: 0,
            start_weight_kg: 0,
            body_region: 'upper',
            high_impact: false,
            axial_load: false,
            primary_muscles: [],
            secondary_muscles: [],
          };
          return {
            key: `${machine.id}-${idx}`,
            machine,
            exerciseName: ex.exercise_name || machine.name,
            defaultUnit: ex.default_unit || machine.default_unit || 'lbs',
            includeStartWeight: ex.include_start_weight ?? true,
            targetSets: ex.target_sets || 3,
            targetRepMin: ex.target_rep_min || 8,
            targetRepMax: ex.target_rep_max || 12,
            restSeconds: ex.rest_seconds || 90,
            notes: ex.notes,
          };
        });
        setItems(built);
        setFocusedItemKey(built[0]?.key || null);
      } else {
        setItems([]);
        setDayBrief(null);
      }
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Unable to load active workout.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedDay) loadWorkoutContext(selectedDay);
  }, [selectedDay, loadWorkoutContext]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('day');
    setSelectedDay(DAYS.some((d) => d.key === requested) ? (requested as DayKey) : dayKeyFor());
  }, []);

  const previousSetsByMachine = useMemo(() => {
    const map = new Map<string, WorkoutSet[]>();
    for (const log of recentSessions) {
      if (!map.has(log.machine_id) && Array.isArray(log.sets) && log.sets.length > 0) {
        map.set(log.machine_id, log.sets);
      }
    }
    return map;
  }, [recentSessions]);

  const focusedItem = useMemo(
    () => items.find((i) => i.key === focusedItemKey) || items[0] || null,
    [items, focusedItemKey]
  );

  const focusedFormCue = useMemo(() => {
    if (!focusedItem) return null;
    const raw = focusedItem.machine as GymMachine & { form_cue?: string };
    return raw.form_cue || focusedItem.machine.notes || null;
  }, [focusedItem]);

  const handleSaveExercise = async (
    itemKey: string,
    payload: {
      machine_id: string;
      exercise_name: string;
      input_unit: WeightUnit;
      load_mode: LoadMode;
      include_start_weight: boolean;
      sets: {
        set_number: number;
        set_type: WorkoutSetType;
        entered_weight: number;
        entered_unit: WeightUnit;
        reps: number;
        rpe?: number | null;
      }[];
      duration_mins?: number;
      cardio_metrics?: CardioMetrics | null;
      notes?: string;
    }
  ) => {
    setSavingKey(itemKey);
    setStatusBanner(null);
    try {
      const res = await logWorkoutSession({
        plan_id: planId,
        day_key: selectedDay ?? 'adhoc',
        ...payload,
        source: 'manual',
      });
      const wrapped = res as unknown as {
        session?: WorkoutLog;
        pr_earned?: boolean;
        pr_sets?: WorkoutSet[];
        new_prs?: string[];
      };
      const session = wrapped.session || (res as WorkoutLog);
      const prLabels: string[] = [];
      const prSets = Array.isArray(wrapped.pr_sets)
        ? wrapped.pr_sets
        : (session?.sets || []).filter((s) => Boolean(s.is_pr));
      if (prSets.length > 0) {
        prSets.forEach((ps) => {
          prLabels.push(`Set ${ps.set_number}: ${ps.entered_weight} ${ps.entered_unit} × ${ps.reps}`);
        });
      } else if (Array.isArray(session?.new_prs) && session.new_prs.length > 0) {
        prLabels.push(...session.new_prs);
      }

      setSavedKeys((prev) => ({ ...prev, [itemKey]: true }));
      if (prLabels.length > 0) {
        setPrsByKey((prev) => ({ ...prev, [itemKey]: prLabels }));
      }
      if (session && session.id) {
        setRecentSessions((prev) => [session, ...prev]);
      }
      setStatusBanner(`Logged ${payload.exercise_name}.`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Failed to log workout session.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleVoiceQuickFill = async (transcript: string) => {
    if (!transcript.trim()) return;
    setVoiceQuickText(transcript);
    setVoiceBusy(true);
    try {
      const parsed = parseSpokenSetsLocally(transcript, machines, defaultUnit);
      let targetMachine = parsed.machine;
      let targetSets = parsed.sets;

      // Also ask backend voice/chat for structured workout intent if local parse was partial
      if (!targetMachine || !targetSets) {
        try {
          const chatRes = await voiceChat({
            message: transcript,
            language,
            include_tts: false,
          });
          if (chatRes.pending_action?.action_type === 'log_workout') {
            const p = chatRes.pending_action.payload as Record<string, unknown>;
            const mid = String(p.machine_id || '');
            const found = machines.find((m) => m.id === mid);
            if (found) targetMachine = found;
            if (Array.isArray(p.sets)) {
              targetSets = (p.sets as Record<string, unknown>[]).map((s, idx) => ({
                set_number: idx + 1,
                set_type: ((s.set_type as WorkoutSetType) || 'working'),
                entered_weight: Number(s.entered_weight || 0),
                entered_unit: ((s.entered_unit as WeightUnit) || defaultUnit),
                reps: Number(s.reps || 10),
                rpe: null,
                completed: false,
                is_pr: false,
              }));
            }
          }
        } catch {
          // Use local parse if voice chat unavailable
        }
      }

      if (targetMachine) {
        const existing = items.find((i) => i.machine.id === targetMachine?.id);
        if (existing) {
          setItems((prev) =>
            prev.map((i) => (i.key === existing.key ? { ...i, voiceSets: targetSets } : i))
          );
          setFocusedItemKey(existing.key);
        } else {
          const newKey = `${targetMachine.id}-${Date.now()}`;
          const nextItem: ActiveWorkoutItem = {
            key: newKey,
            machine: targetMachine,
            exerciseName: targetMachine.name,
            defaultUnit: targetSets?.[0]?.entered_unit || targetMachine.default_unit || defaultUnit,
            includeStartWeight: true,
            targetSets: targetSets?.length || 3,
            targetRepMin: 8,
            targetRepMax: 12,
            restSeconds: 90,
            voiceSets: targetSets,
          };
          setItems((prev) => [nextItem, ...prev]);
          setFocusedItemKey(newKey);
        }
        setStatusBanner(`Voice pre-filled "${targetMachine.name}" from: "${transcript}"`);
      } else if (focusedItem && targetSets) {
        setItems((prev) =>
          prev.map((i) => (i.key === focusedItem.key ? { ...i, voiceSets: targetSets } : i))
        );
        setStatusBanner(`Pre-filled sets on ${focusedItem.exerciseName}.`);
      } else {
        setStatusBanner(`Heard "${transcript}". Pick a machine below or try naming the machine.`);
      }
    } finally {
      setVoiceBusy(false);
    }
  };

  const addAdhocMachine = (machine: GymMachine) => {
    const newKey = `${machine.id}-${Date.now()}`;
    const newItem: ActiveWorkoutItem = {
      key: newKey,
      machine,
      exerciseName: machine.name,
      defaultUnit: machine.default_unit || defaultUnit,
      includeStartWeight: true,
      targetSets: machine.load_mode === 'cardio' ? 1 : 3,
      targetRepMin: 8,
      targetRepMax: 12,
      restSeconds: machine.body_region === 'lower' ? 120 : 90,
    };
    setItems((prev) => [...prev, newItem]);
    setFocusedItemKey(newKey);
    setAdhocOpen(false);
  };

  const filteredAdhoc = useMemo(() => {
    const q = adhocSearch.trim().toLowerCase();
    if (!q) return machines;
    return machines.filter(
      (m) => m.name.toLowerCase().includes(q) || m.brand.toLowerCase().includes(q)
    );
  }, [machines, adhocSearch]);

  const totalEarnedPrs = Object.values(prsByKey).flat();
  const guideItem = items.find((i) => i.key === guideItemKey) || null;
  const closeGuide = useCallback(() => setGuideItemKey(null), []);

  return (
    <main className="mx-auto max-w-3xl px-4 pt-5 pb-40 safe-bottom-nav">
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
              Active Gym Logger
            </h1>
            <p className="text-xs text-ink-muted">
              {planName}
              {dayBrief && items.length > 0
                ? ` · ${dayBrief.title} · ${items.length} exercises · ~${dayBrief.minutes} min`
                : ''}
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
            className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-semibold text-accent-onPrimary"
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

      {/* Day Switcher */}
      <div className="mt-4 flex items-center justify-between gap-2 overflow-x-auto pb-1">
        <div className="flex items-center gap-1.5">
          {DAYS.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => setSelectedDay(d.key)}
              className={`min-h-[34px] rounded-full border px-3 text-xs font-medium ${
                selectedDay === d.key
                  ? 'border-accent-primary bg-accent-primary text-accent-onPrimary font-semibold'
                  : 'border-subtle bg-surface text-ink-secondary'
              }`}
            >
              {d.short}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setAdhocOpen(true)}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-subtle bg-elevated px-3 text-xs font-medium text-ink-primary active:scale-[0.97]"
        >
          <Plus className="h-3.5 w-3.5 text-accent-primary" strokeWidth={2} />
          Ad-hoc machine
        </button>
      </div>

      {/* Sleep Recovery Override Banner */}
      {recoveryBanner?.sleep_override_active ? (
        <div
          role="status"
          className="mt-3 bento-card flex items-start gap-3 border-accent-warning/40 bg-accent-warning/10 p-3.5"
        >
          <MoonStar className="mt-0.5 h-5 w-5 shrink-0 text-accent-warning" strokeWidth={1.75} aria-hidden="true" />
          <div className="text-xs">
            <p className="font-semibold text-accent-warning">
              Sleep recovery override ({recoveryBanner.sleep_hours?.toFixed(1)}h sleep)
            </p>
            <p className="mt-0.5 text-ink-secondary">
              {recoveryBanner.message ||
                `Target load reduced by ${recoveryBanner.reduction_percent}% today due to short sleep.`}
            </p>
          </div>
        </div>
      ) : null}

      {/* Session PR Celebration Banner */}
      {totalEarnedPrs.length > 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 bento-card flex items-center gap-2.5 border-accent-success/40 bg-accent-success/15 p-3.5 text-xs"
        >
          <Trophy className="h-4 w-4 shrink-0 text-accent-success" strokeWidth={2} aria-hidden="true" />
          <span className="font-semibold text-accent-success">
            Session PRs earned: {totalEarnedPrs.join(' · ')}
          </span>
        </div>
      ) : null}

      {/* Voice Quick-Fill Strip */}
      <section className="mt-3 bento-card p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-voice" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-xs font-semibold text-ink-primary">Voice Quick-Fill</span>
          </div>
          <VoiceRecorderButton
            language={language}
            onTranscript={handleVoiceQuickFill}
            onError={(msg) => setStatusBanner(msg)}
            label="Speak set"
          />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleVoiceQuickFill(voiceQuickText);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={voiceQuickText}
            onChange={(e) => setVoiceQuickText(e.target.value)}
            placeholder='Try "V-Squat 3 sets of 10 with 90 lbs"…'
            aria-label="Voice or typed quick-fill command"
            className="h-10 flex-1 rounded-xl border border-subtle bg-elevated px-3 text-sm text-ink-primary placeholder:text-ink-muted"
          />
          <button
            type="submit"
            disabled={voiceBusy || !voiceQuickText.trim()}
            className="min-h-[40px] rounded-xl border border-subtle bg-elevated px-3.5 text-xs font-semibold text-ink-primary disabled:opacity-50"
          >
            {voiceBusy ? 'Applying…' : 'Fill'}
          </button>
        </form>
        {statusBanner ? (
          <p aria-live="polite" className="text-xs text-ink-secondary">
            {statusBanner}
          </p>
        ) : null}
      </section>

      {/* Focused Exercise Anatomical Highlighter */}
      {focusedItem ? (
        <div className="mt-4">
          <MuscleAnatomyCard
            title={focusedItem.exerciseName}
            subtitle={`${focusedItem.machine.brand} · Focus Highlight`}
            primaryMuscles={focusedItem.machine.primary_muscles || []}
            secondaryMuscles={focusedItem.machine.secondary_muscles || []}
            formCue={focusedFormCue}
            compact
          />
        </div>
      ) : null}

      {/* Exercise Logger Cards */}
      <div className="mt-4 space-y-4">
        {loading ? (
          <div className="bento-card p-6 text-center text-xs text-ink-muted">
            Loading today’s exercises…
          </div>
        ) : items.length === 0 ? (
          <div className="bento-card bento-squircle p-6 text-center">
            <Dumbbell className="mx-auto h-7 w-7 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-ink-secondary">
              Rest day or no exercises scheduled for this day
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Tap &ldquo;Ad-hoc machine&rdquo; above to log any Hammer Strength, Life Fitness, Precor, or Panatta exercise right now.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.key}
              onFocus={() => setFocusedItemKey(item.key)}
              onClick={() => setFocusedItemKey(item.key)}
            >
              {savedKeys[item.key] ? (
                <div className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-medium text-accent-success">
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>Saved to session history</span>
                </div>
              ) : null}
              <ExerciseSetLoggerCard
                machine={item.machine}
                exerciseName={item.exerciseName}
                initialUnit={item.defaultUnit}
                initialIncludeStartWeight={item.includeStartWeight}
                initialSets={item.voiceSets}
                previousSets={previousSetsByMachine.get(item.machine.id) || []}
                targetSets={item.targetSets}
                targetRepMin={item.targetRepMin}
                targetRepMax={item.targetRepMax}
                restSeconds={item.restSeconds}
                notes={item.notes}
                saving={savingKey === item.key}
                isSaved={Boolean(savedKeys[item.key])}
                savedSessionPrs={prsByKey[item.key] || []}
                onShowGuide={() => setGuideItemKey(item.key)}
                onSetCompleted={(restSecs) => {
                  setTimerSeconds(restSecs || 90);
                  setTimerResetToken((t) => t + 1);
                  setTimerVisible(true);
                }}
                onSaveSession={(payload) => handleSaveExercise(item.key, payload)}
              />
            </div>
          ))
        )}
      </div>

      <ExerciseGuideSheet
        machine={guideItem?.machine || null}
        exerciseName={guideItem?.exerciseName}
        target={
          guideItem
            ? {
                sets: guideItem.targetSets,
                repMin: guideItem.targetRepMin,
                repMax: guideItem.targetRepMax,
                restSeconds: guideItem.restSeconds,
              }
            : undefined
        }
        onClose={closeGuide}
      />

      {/* Floating VoltFit Rest Timer Bar */}
      <RestTimerBar
        visible={timerVisible}
        initialSeconds={timerSeconds}
        resetToken={timerResetToken}
        onDismiss={() => setTimerVisible(false)}
      />

      {/* Ad-hoc Machine Picker Modal */}
      {adhocOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pick an ad-hoc machine"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 overscroll-contain"
        >
          <div className="sheet-enter bento-card w-full max-w-lg max-h-[82vh] flex flex-col rounded-t-[24px] sm:rounded-[24px] overflow-hidden">
            <div className="flex items-center justify-between border-b border-subtle px-4 py-3.5">
              <h2 className="text-base font-semibold text-ink-primary">Pick Machine to Log</h2>
              <button
                type="button"
                onClick={() => setAdhocOpen(false)}
                aria-label="Close ad-hoc machine picker"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-elevated text-ink-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-3 border-b border-subtle">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-ink-muted" />
                <input
                  type="search"
                  placeholder="Search machine or brand…"
                  value={adhocSearch}
                  onChange={(e) => setAdhocSearch(e.target.value)}
                  className="h-11 w-full rounded-xl border border-subtle bg-elevated pl-9 pr-3 text-sm text-ink-primary"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredAdhoc.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => addAdhocMachine(m)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-subtle bg-elevated/60 p-3 text-left hover:border-accent-primary/60"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink-primary truncate">{m.name}</p>
                    <p className="font-mono text-[11px] text-ink-muted">
                      {m.brand} · {m.default_unit} · {m.load_mode}
                    </p>
                  </div>
                  <Plus className="h-4 w-4 shrink-0 text-accent-primary" />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      <BottomNav mode={uiMode} language={language} />
    </main>
  );
}
