'use client';

import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Dumbbell,
  Flame,
  Plus,
  RotateCcw,
  Trash2,
  Trophy,
} from 'lucide-react';
import { UnitTogglePill } from '@/components/UnitTogglePill';
import { convertWeight, getQuickPlateChips } from '@/lib/units';
import type {
  CardioMetrics,
  GymMachine,
  LoadMode,
  WeightUnit,
  WorkoutSet,
  WorkoutSetType,
} from '@/types/nutriva';

export interface EditableSetRow {
  set_number: number;
  set_type: WorkoutSetType;
  entered_weight: number;
  entered_unit: WeightUnit;
  reps: number;
  rpe: number | null;
  completed: boolean;
  is_pr?: boolean;
}

export interface ExerciseSetLoggerCardProps {
  machine: GymMachine;
  exerciseName: string;
  initialUnit?: WeightUnit;
  initialIncludeStartWeight?: boolean;
  initialSets?: EditableSetRow[];
  previousSets?: WorkoutSet[];
  targetSets?: number;
  targetRepMin?: number;
  targetRepMax?: number;
  restSeconds?: number;
  notes?: string;
  saving?: boolean;
  savedSessionPrs?: string[];
  isSaved?: boolean;
  onSetCompleted?: (restSeconds: number) => void;
  onShowGuide?: () => void;
  onSaveSession: (payload: {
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
  }) => Promise<void>;
}

const SET_TYPE_LABELS: { value: WorkoutSetType; label: string }[] = [
  { value: 'warmup', label: 'Warm' },
  { value: 'working', label: 'Work' },
  { value: 'dropset', label: 'Drop' },
  { value: 'failure', label: 'Fail' },
];

const LOAD_MODE_BADGE: Record<LoadMode, string> = {
  per_side: 'Per side',
  total_added: 'Total added',
  pin_stack: 'Pin stack',
  bodyweight_assist: 'BW assist',
  cardio: 'Cardio',
};

export function ExerciseSetLoggerCard({
  machine,
  exerciseName,
  initialUnit,
  initialIncludeStartWeight = true,
  initialSets,
  previousSets = [],
  targetSets = 3,
  targetRepMin = 8,
  targetRepMax = 12,
  restSeconds = 90,
  notes = '',
  saving = false,
  savedSessionPrs = [],
  isSaved = false,
  onSetCompleted,
  onShowGuide,
  onSaveSession,
}: ExerciseSetLoggerCardProps) {
  const [unit, setUnit] = useState<WeightUnit>(initialUnit || machine.default_unit || 'lbs');
  const [includeStartWeight, setIncludeStartWeight] = useState<boolean>(initialIncludeStartWeight);
  const [activeSetIdx, setActiveSetIdx] = useState<number>(0);
  const [sessionNotes, setSessionNotes] = useState<string>(notes);

  const [sets, setSets] = useState<EditableSetRow[]>(() => {
    if (initialSets && initialSets.length > 0) {
      return initialSets;
    }
    const count = Math.max(1, targetSets);
    return Array.from({ length: count }, (_, idx) => {
      const prev = previousSets[idx];
      const defaultUnit = initialUnit || machine.default_unit || 'lbs';
      const prefillWeight = prev
        ? convertWeight(prev.entered_weight, prev.entered_unit, defaultUnit, 1)
        : 0;
      const prefillReps = prev?.reps || targetRepMax || 10;
      return {
        set_number: idx + 1,
        set_type: 'working',
        entered_weight: prefillWeight,
        entered_unit: defaultUnit,
        reps: prefillReps,
        rpe: prev?.rpe ?? null,
        completed: false,
        is_pr: false,
      };
    });
  });

  // Cardio state when machine.load_mode === 'cardio'
  const [durationMins, setDurationMins] = useState<number>(25);
  const [distanceKm, setDistanceKm] = useState<string>('');
  const [speedKmh, setSpeedKmh] = useState<string>('');
  const [inclinePct, setInclinePct] = useState<string>('');
  const [floors, setFloors] = useState<string>('');
  const [avgHr, setAvgHr] = useState<string>('');
  const [cardioCalories, setCardioCalories] = useState<string>('');

  // Sync voice-filled or externally updated sets
  useEffect(() => {
    if (initialSets && initialSets.length > 0) {
      setSets(initialSets);
    }
  }, [initialSets]);

  const handleUnitToggle = (nextUnit: WeightUnit) => {
    if (nextUnit === unit) return;
    setSets((prev) =>
      prev.map((row) => ({
        ...row,
        entered_weight: convertWeight(row.entered_weight, row.entered_unit, nextUnit, 1),
        entered_unit: nextUnit,
      }))
    );
    setUnit(nextUnit);
  };

  const quickPlates = getQuickPlateChips(unit);
  const isCardio = machine.load_mode === 'cardio';

  const startWeightValue =
    unit === 'lbs'
      ? machine.start_weight_lbs || convertWeight(machine.start_weight_kg || 0, 'kg', 'lbs', 1)
      : machine.start_weight_kg || convertWeight(machine.start_weight_lbs || 0, 'lbs', 'kg', 1);

  const hasStartWeight =
    !isCardio &&
    (machine.load_mode === 'per_side' || machine.load_mode === 'total_added') &&
    startWeightValue > 0;

  const updateRow = (idx: number, patch: Partial<EditableSetRow>) => {
    setSets((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const applyQuickPlate = (plate: number) => {
    const targetIdx = Math.min(activeSetIdx, Math.max(0, sets.length - 1));
    setSets((prev) =>
      prev.map((row, i) =>
        i === targetIdx
          ? {
              ...row,
              entered_weight: Math.max(0, Number((row.entered_weight + plate).toFixed(1))),
              entered_unit: unit,
            }
          : row
      )
    );
  };

  const addSet = () => {
    setSets((prev) => {
      const last = prev[prev.length - 1];
      const next: EditableSetRow = {
        set_number: prev.length + 1,
        set_type: last?.set_type || 'working',
        entered_weight: last ? last.entered_weight : 0,
        entered_unit: unit,
        reps: last ? last.reps : targetRepMax,
        rpe: last?.rpe ?? null,
        completed: false,
        is_pr: false,
      };
      setActiveSetIdx(prev.length);
      return [...prev, next];
    });
  };

  const removeSet = (idx: number) => {
    if (sets.length <= 1) return;
    setSets((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((row, i) => ({ ...row, set_number: i + 1 }))
    );
    setActiveSetIdx((curr) => Math.max(0, Math.min(curr, sets.length - 2)));
  };

  const toggleComplete = (idx: number) => {
    const current = sets[idx];
    const nextDone = !current?.completed;
    updateRow(idx, { completed: nextDone });
    if (nextDone) {
      if (idx + 1 < sets.length) {
        setActiveSetIdx(idx + 1);
      }
      onSetCompleted?.(restSeconds);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCardio) {
      await onSaveSession({
        machine_id: machine.id,
        exercise_name: exerciseName,
        input_unit: unit,
        load_mode: machine.load_mode,
        include_start_weight: false,
        sets: [],
        duration_mins: Math.max(1, durationMins),
        cardio_metrics: {
          duration_mins: Math.max(1, durationMins),
          distance_km: distanceKm ? Number(distanceKm) : null,
          speed_kmh: speedKmh ? Number(speedKmh) : null,
          incline_pct: inclinePct ? Number(inclinePct) : null,
          floors: floors ? Number(floors) : null,
          avg_hr: avgHr ? Number(avgHr) : null,
          calories: cardioCalories ? Number(cardioCalories) : null,
        },
        notes: sessionNotes,
      });
      return;
    }

    await onSaveSession({
      machine_id: machine.id,
      exercise_name: exerciseName,
      input_unit: unit,
      load_mode: machine.load_mode,
      include_start_weight: includeStartWeight,
      sets: sets.map((s, idx) => ({
        set_number: idx + 1,
        set_type: s.set_type,
        entered_weight: Number(s.entered_weight) || 0,
        entered_unit: s.entered_unit,
        reps: Math.max(0, Math.round(Number(s.reps) || 0)),
        rpe: s.rpe !== null && s.rpe !== undefined ? Number(s.rpe) : null,
      })),
      notes: sessionNotes,
    });
  };

  const completedCount = sets.filter((s) => s.completed).length;

  return (
    <form
      onSubmit={handleSubmit}
      className="bento-card bento-squircle p-4 sm:p-5 text-ink-primary"
      aria-label={`Log sets for ${exerciseName}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-subtle bg-elevated px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
              <Dumbbell className="h-3 w-3 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
              {machine.brand}
            </span>
            <span className="rounded-full border border-subtle bg-elevated px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
              {LOAD_MODE_BADGE[machine.load_mode]}
            </span>
            {!isCardio ? (
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                Target {targetSets} × {targetRepMin}–{targetRepMax}
              </span>
            ) : null}
          </div>
          <h3 className="mt-1.5 font-sans text-lg font-semibold tracking-tight text-ink-primary break-words">
            {exerciseName}
          </h3>
          {onShowGuide ? (
            <button
              type="button"
              onClick={onShowGuide}
              className="btn-press mt-1.5 inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-3 text-xs font-medium text-accent-primary"
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              How to do it
            </button>
          ) : null}
        </div>

        {!isCardio ? (
          <div className="shrink-0">
            <UnitTogglePill
              unit={unit}
              onChange={handleUnitToggle}
              label={`Weight unit for ${exerciseName}`}
            />
          </div>
        ) : null}
      </div>

      {/* PR Banner Reveal */}
      {savedSessionPrs.length > 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 flex items-center gap-2.5 rounded-xl border border-accent-success/40 bg-accent-success/15 px-3.5 py-2.5 text-xs font-medium text-ink-primary"
        >
          <Trophy className="h-4 w-4 shrink-0 text-accent-success" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-semibold text-accent-success">New Personal Record: </span>
            <span className="text-ink-primary">{savedSessionPrs.join(' · ')}</span>
          </div>
        </div>
      ) : null}

      {/* Machine Starting Resistance Toggle */}
      {hasStartWeight ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-subtle bg-elevated/80 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-primary">
              Include machine start resistance
            </p>
            <p className="font-mono text-[11px] tabular-nums text-ink-muted">
              +{startWeightValue.toFixed(1)} {unit}{' '}
              {machine.load_mode === 'per_side' ? 'per side (bilateral)' : 'sled / arm'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={includeStartWeight}
            onClick={() => setIncludeStartWeight((v) => !v)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-subtle p-0.5 btn-press ${
              includeStartWeight ? 'bg-accent-primary' : 'bg-surface'
            }`}
            aria-label="Toggle machine starting weight"
          >
            <span
              className={`h-5 w-5 rounded-full bg-canvas shadow-sm ${
                includeStartWeight ? 'bg-surface' : 'bg-ink-muted'
              }`}
              style={{
                transform: includeStartWeight ? 'translateX(20px)' : 'translateX(0px)',
                transition: 'transform 160ms cubic-bezier(0.23, 1, 0.32, 1)',
              }}
            />
          </button>
        </div>
      ) : null}

      {/* Cardio Logger vs Strength Set Table */}
      {isCardio ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs text-ink-secondary">
            <span>Duration (min)</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={300}
              value={durationMins}
              onChange={(e) => setDurationMins(Number(e.target.value) || 0)}
              className="h-11 rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-secondary">
            <span>Distance (km)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min={0}
              placeholder="2.5…"
              value={distanceKm}
              onChange={(e) => setDistanceKm(e.target.value)}
              className="h-11 rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-secondary">
            <span>Speed (km/h)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min={0}
              placeholder="5.5…"
              value={speedKmh}
              onChange={(e) => setSpeedKmh(e.target.value)}
              className="h-11 rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-secondary">
            <span>Incline (%)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.5"
              min={0}
              placeholder="3.0…"
              value={inclinePct}
              onChange={(e) => setInclinePct(e.target.value)}
              className="h-11 rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-secondary">
            <span>Floors / Stairs</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="40…"
              value={floors}
              onChange={(e) => setFloors(e.target.value)}
              className="h-11 rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-secondary">
            <span>Avg HR / kcal</span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                inputMode="numeric"
                min={40}
                max={220}
                placeholder="132"
                aria-label="Average heart rate"
                value={avgHr}
                onChange={(e) => setAvgHr(e.target.value)}
                className="h-11 rounded-xl border border-subtle bg-elevated px-2.5 font-mono text-base tabular-nums text-ink-primary"
              />
              <input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="210"
                aria-label="Calories burned"
                value={cardioCalories}
                onChange={(e) => setCardioCalories(e.target.value)}
                className="h-11 rounded-xl border border-subtle bg-elevated px-2.5 font-mono text-base tabular-nums text-ink-primary"
              />
            </div>
          </label>
        </div>
      ) : (
        <>
          {/* Quick-Plate Chips */}
          <div className="mt-3">
            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <span>
                Quick plates for <span className="font-mono text-ink-secondary">Set {activeSetIdx + 1}</span>
                {machine.load_mode === 'per_side' ? ' (per side)' : ''}
              </span>
              <button
                type="button"
                onClick={() => updateRow(activeSetIdx, { entered_weight: 0 })}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-ink-muted hover:text-ink-primary btn-press"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                Zero
              </button>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {quickPlates.map((plate) => (
                <button
                  key={plate}
                  type="button"
                  onClick={() => applyQuickPlate(plate)}
                  className="min-h-[36px] rounded-lg border border-subtle bg-elevated px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-ink-primary hover:border-accent-primary/50 active:scale-[0.96] transition-transform duration-150 ease-out"
                >
                  +{plate} {unit}
                </button>
              ))}
            </div>
          </div>

          {/* Gym-Floor Set Rows */}
          <div className="mt-4 space-y-2.5">
            <div className="grid grid-cols-[20px_58px_minmax(0,1fr)_44px_40px_44px] items-center gap-1 px-1 text-[11px] font-medium text-ink-muted">
              <span>Set</span>
              <span>Type</span>
              <span>
                {machine.load_mode === 'bodyweight_assist' ? `Assist (${unit})` : `Weight (${unit})`}
              </span>
              <span>Reps</span>
              <span>RPE</span>
              <span className="text-right">Done</span>
            </div>

            {sets.map((row, idx) => {
              const prev = previousSets[idx];
              const prevDisplay = prev
                ? `${convertWeight(prev.entered_weight, prev.entered_unit, unit, 1)} ${unit} × ${prev.reps}`
                : 'No prev';
              const isSelected = idx === activeSetIdx;

              return (
                <div
                  key={`${row.set_number}-${idx}`}
                  onFocus={() => setActiveSetIdx(idx)}
                  className={`rounded-xl border p-2 ${
                    row.completed
                      ? 'border-accent-success/40 bg-accent-success/10'
                      : isSelected
                        ? 'border-accent-primary/50 bg-elevated/90'
                        : 'border-subtle bg-elevated/50'
                  }`}
                >
                  <div className="grid grid-cols-[20px_58px_minmax(0,1fr)_44px_40px_44px] items-center gap-1">
                    <div className="flex flex-col items-center">
                      <span className="font-mono text-xs font-semibold tabular-nums text-ink-primary">
                        {row.set_number}
                      </span>
                      {row.is_pr ? (
                        <span className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-accent-success px-1 py-0.5 font-mono text-[9px] font-semibold text-accent-onPrimary">
                          PR
                        </span>
                      ) : null}
                    </div>

                    <select
                      aria-label={`Set ${row.set_number} type`}
                      value={row.set_type}
                      onChange={(e) =>
                        updateRow(idx, { set_type: e.target.value as WorkoutSetType })
                      }
                      className="h-10 w-full min-w-0 rounded-lg border border-subtle bg-surface px-1 text-xs font-medium text-ink-primary"
                    >
                      {SET_TYPE_LABELS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min={0}
                      aria-label={`Set ${row.set_number} weight in ${unit}`}
                      value={row.entered_weight === 0 ? '' : row.entered_weight}
                      placeholder="0"
                      onChange={(e) =>
                        updateRow(idx, {
                          entered_weight: Number(e.target.value) || 0,
                          entered_unit: unit,
                        })
                      }
                      className="h-10 w-full min-w-0 rounded-lg border border-subtle bg-surface px-1.5 font-mono text-base tabular-nums text-ink-primary"
                    />

                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={300}
                      aria-label={`Set ${row.set_number} reps`}
                      value={row.reps === 0 ? '' : row.reps}
                      placeholder="10"
                      onChange={(e) =>
                        updateRow(idx, { reps: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-10 w-full min-w-0 rounded-lg border border-subtle bg-surface px-1.5 font-mono text-base tabular-nums text-ink-primary"
                    />

                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min={1}
                      max={10}
                      aria-label={`Set ${row.set_number} RPE`}
                      value={row.rpe ?? ''}
                      placeholder="8"
                      onChange={(e) =>
                        updateRow(idx, {
                          rpe: e.target.value === '' ? null : Math.min(10, Math.max(1, Number(e.target.value))),
                        })
                      }
                      className="h-10 w-full min-w-0 rounded-lg border border-subtle bg-surface px-1 text-center font-mono text-base tabular-nums text-ink-primary"
                    />

                    <button
                      type="button"
                      onClick={() => toggleComplete(idx)}
                      aria-pressed={row.completed}
                      aria-label={`Mark set ${row.set_number} ${row.completed ? 'incomplete' : 'complete'}`}
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border active:scale-[0.96] transition-transform duration-150 ease-out ${
                        row.completed
                          ? 'border-accent-success bg-accent-success text-accent-onPrimary'
                          : 'border-subtle bg-surface text-ink-secondary hover:border-accent-primary/60'
                      }`}
                    >
                      <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                    </button>
                  </div>

                  {/* Ghost Prev & Remove Row */}
                  <div className="mt-1.5 flex items-center justify-between px-1 text-[11px]">
                    <span className="font-mono tabular-nums text-ink-muted">
                      Prev: {prevDisplay}
                    </span>
                    {sets.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeSet(idx)}
                        aria-label={`Remove set ${row.set_number}`}
                        className="inline-flex items-center gap-1 text-ink-muted hover:text-accent-danger"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={addSet}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-2 text-xs font-medium text-ink-primary hover:border-accent-primary/50 active:scale-[0.97] transition-transform duration-150 ease-out"
            >
              <Plus className="h-3.5 w-3.5 text-accent-primary" strokeWidth={2} aria-hidden="true" />
              Add set
            </button>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {completedCount}/{sets.length} sets checked
            </span>
          </div>
        </>
      )}

      {/* Optional Notes & Save CTA */}
      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <input
          type="text"
          value={sessionNotes}
          onChange={(e) => setSessionNotes(e.target.value)}
          placeholder="Seat setting or cue notes…"
          aria-label="Exercise notes"
          className="h-11 flex-1 rounded-xl border border-subtle bg-elevated px-3 text-sm text-ink-primary placeholder:text-ink-muted"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-accent-primary px-5 py-2.5 text-sm font-semibold text-accent-onPrimary disabled:opacity-60 active:scale-[0.97] transition-transform duration-150 ease-out"
        >
          <Flame className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          {saving ? 'Logging…' : isSaved ? 'Update Exercise Log' : 'Log Exercise'}
        </button>
      </div>
    </form>
  );
}
