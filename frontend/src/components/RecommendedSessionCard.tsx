'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, ChevronRight } from 'lucide-react';
import { MuscleAnatomyCard } from '@/components/MuscleAnatomyCard';
import { ExerciseGuideSheet } from '@/components/ExerciseGuideSheet';
import type { GymMachine, WorkoutPlan, WorkoutPlanExercise } from '@/types/nutriva';
import { dayKeyFor, dayTitle, estimateSessionMinutes, isRestDay } from '@/lib/workoutPlan';

interface RecommendedSessionCardProps {
  plan: WorkoutPlan | null;
  machines: GymMachine[];
  trainedToday: boolean;
  /** Shown on rest days so recovery still has a concrete "what to do". */
  stepsTarget: number;
}

// Rest days point at the low-impact library entries the parents plan also uses.
const RECOVERY_MACHINE_IDS = ['morning_walk', 'gentle_mobility'];

export function RecommendedSessionCard({ plan, machines, trainedToday, stepsTarget }: RecommendedSessionCardProps) {
  const [guide, setGuide] = useState<{ machine: GymMachine; exercise?: WorkoutPlanExercise } | null>(null);
  const closeGuide = useCallback(() => setGuide(null), []);

  const machineMap = useMemo(() => new Map(machines.map((m) => [m.id, m])), [machines]);
  const today = plan?.days?.[dayKeyFor()];
  const rest = isRestDay(today);
  const exercises = today?.exercises || [];
  const minutes = estimateSessionMinutes(exercises);

  const { primary, secondary } = useMemo(() => {
    const p = new Set<string>();
    const s = new Set<string>();
    for (const ex of exercises) {
      const m = machineMap.get(ex.machine_id);
      m?.primary_muscles.forEach((k) => p.add(k));
      m?.secondary_muscles.forEach((k) => s.add(k));
    }
    return { primary: Array.from(p), secondary: Array.from(s) };
  }, [exercises, machineMap]);

  const recovery = RECOVERY_MACHINE_IDS.map((id) => machineMap.get(id)).filter(Boolean) as GymMachine[];

  if (!plan) return null;

  return (
    <section aria-labelledby="recommended-session-title" className="session-card rounded-[30px] p-4 pb-5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 rounded-full bg-black/30 px-3.5 py-2 text-sm text-ink-primary">
          <span className={`h-2.5 w-2.5 rounded-full ${trainedToday ? 'bg-accent-success' : 'bg-accent-primary'}`} aria-hidden="true" />
          {trainedToday ? 'Done today' : rest ? 'Recovery day' : 'Recommended session'}
        </span>
        {!rest && minutes > 0 ? (
          <span className="rounded-full bg-black/30 px-3.5 py-2 font-mono text-sm tabular-nums text-ink-secondary">
            {minutes} min
          </span>
        ) : null}
      </div>

      <h2 id="recommended-session-title" className="mt-4 px-1 font-display text-[28px] font-semibold leading-tight text-ink-primary">
        {rest ? 'Rest & recover' : dayTitle(today)}
      </h2>

      {rest ? (
        <p className="mt-1 px-1 text-sm text-ink-secondary">
          Aim for {stepsTarget.toLocaleString('en-IN')} easy steps and a few minutes of mobility.
        </p>
      ) : primary.length > 0 ? (
        <div className="mx-auto mt-3 max-w-[300px]">
          <MuscleAnatomyCard primaryMuscles={primary} secondaryMuscles={secondary} bare compact />
        </div>
      ) : null}

      <ul className="mt-4 space-y-2" aria-label={rest ? 'Recovery activities' : "Today's exercises"}>
        {(rest ? recovery.map((m) => ({ machine: m, exercise: undefined })) : exercises.map((ex) => ({ machine: machineMap.get(ex.machine_id), exercise: ex })))
          .filter((row): row is { machine: GymMachine; exercise: WorkoutPlanExercise | undefined } => Boolean(row.machine))
          .map(({ machine, exercise }, idx) => (
            <li key={`${machine.id}-${idx}`}>
              <button
                type="button"
                onClick={() => setGuide({ machine, exercise })}
                className="btn-press flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-black/25 px-3.5 py-3 text-left"
              >
                <span className="font-mono text-xs tabular-nums text-ink-muted">{String(idx + 1).padStart(2, '0')}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink-primary">
                    {exercise?.exercise_name || machine.name}
                  </span>
                  <span className="block font-mono text-[11px] tabular-nums text-ink-muted">
                    {exercise && machine.load_mode !== 'cardio'
                      ? `${exercise.target_sets} × ${exercise.target_rep_min}–${exercise.target_rep_max} · ${exercise.rest_seconds}s rest`
                      : exercise?.duration_mins
                        ? `${exercise.duration_mins} min`
                        : machine.guide?.tempo || 'Easy pace'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-xs text-accent-primary">
                  How to
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
      </ul>

      {!rest ? (
        <Link
          href="/workouts/active"
          className="btn-press mt-4 flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-accent-primary text-sm font-semibold text-accent-onPrimary"
        >
          {trainedToday ? (
            <>
              <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
              Review today&apos;s sets
            </>
          ) : (
            <>
              Start workout
              <ArrowUpRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </>
          )}
        </Link>
      ) : null}

      <ExerciseGuideSheet
        machine={guide?.machine || null}
        exerciseName={guide?.exercise?.exercise_name}
        target={
          guide?.exercise
            ? {
                sets: guide.exercise.target_sets,
                repMin: guide.exercise.target_rep_min,
                repMax: guide.exercise.target_rep_max,
                restSeconds: guide.exercise.rest_seconds,
              }
            : undefined
        }
        onClose={closeGuide}
      />
    </section>
  );
}
