'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Dumbbell, Footprints } from 'lucide-react';
import { ExerciseGuideSheet } from '@/components/ExerciseGuideSheet';
import { listWorkoutPresets } from '@/lib/api';
import { dayKeyFor, estimateSessionMinutes, isRestDay } from '@/lib/workoutPlan';
import type { GymMachine, WorkoutPlan, WorkoutPlanExercise } from '@/types/nutriva';

interface SimpleActivityCardProps {
  activePlan: WorkoutPlan | null;
  machines: GymMachine[];
  isTelugu: boolean;
}

// Family members who never pick a split still get the seeded low-impact routine.
const PARENTS_PRESET_ID = 'parents_daily_wellness';

export function SimpleActivityCard({ activePlan, machines, isTelugu }: SimpleActivityCardProps) {
  const [presetPlan, setPresetPlan] = useState<WorkoutPlan | null>(null);
  const [guideRow, setGuideRow] = useState<{ machine: GymMachine; exercise: WorkoutPlanExercise } | null>(null);
  const closeGuide = useCallback(() => setGuideRow(null), []);

  useEffect(() => {
    if (activePlan) return;
    let cancelled = false;
    listWorkoutPresets()
      .then((presets) => {
        if (!cancelled) setPresetPlan(presets.find((p) => p.id === PARENTS_PRESET_ID) || null);
      })
      .catch(() => {
        // The card simply stays hidden when presets can't load.
      });
    return () => {
      cancelled = true;
    };
  }, [activePlan]);

  const plan = activePlan || presetPlan;
  const machineMap = useMemo(() => new Map(machines.map((m) => [m.id, m])), [machines]);
  const today = plan?.days?.[dayKeyFor()];
  const rows = (today?.exercises || [])
    .map((exercise) => ({ exercise, machine: machineMap.get(exercise.machine_id) }))
    .filter((row): row is { exercise: WorkoutPlanExercise; machine: GymMachine } => Boolean(row.machine));

  if (!plan) return null;

  const minutes = estimateSessionMinutes(today?.exercises);
  const minLabel = isTelugu ? 'నిమిషాలు' : 'min';

  return (
    <section aria-labelledby="simple-activity-title" className="bento-card p-5 space-y-4">
      <div>
        <h2 id="simple-activity-title" className="text-xl font-semibold text-ink-primary">
          {isTelugu ? 'ఈ రోజు వ్యాయామం' : 'Today’s activity'}
        </h2>
        {minutes > 0 ? (
          <p className="mt-0.5 text-sm text-ink-secondary">
            {isTelugu ? 'మొత్తం' : 'About'} <span className="font-mono tabular-nums">{minutes}</span> {minLabel}
          </p>
        ) : null}
      </div>

      {isRestDay(today) || rows.length === 0 ? (
        <p className="text-base text-ink-secondary">
          {isTelugu
            ? 'ఈ రోజు విశ్రాంతి తీసుకోండి. కొంచెం నెమ్మదిగా నడిస్తే చాలు.'
            : 'Rest day — a short, easy walk is plenty.'}
        </p>
      ) : (
        <ul className="space-y-2.5" aria-label={isTelugu ? 'ఈ రోజు చేయాల్సినవి' : 'Today’s activities'}>
          {rows.map(({ exercise, machine }, idx) => (
            <li key={`${machine.id}-${idx}`}>
              <button
                type="button"
                onClick={() => setGuideRow({ machine, exercise })}
                className="btn-press flex min-h-[68px] w-full items-center gap-3.5 rounded-[20px] border border-subtle bg-elevated px-4 py-3 text-left"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-primary text-accent-onPrimary">
                  {machine.load_mode === 'cardio' ? (
                    <Footprints className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Dumbbell className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold leading-snug text-ink-primary">
                    {(isTelugu && machine.name_te) || exercise.exercise_name || machine.name}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-ink-secondary">
                    {exercise.duration_mins ? (
                      <span>
                        <span className="font-mono tabular-nums">{exercise.duration_mins}</span> {minLabel}
                      </span>
                    ) : (
                      <span className="font-mono tabular-nums">
                        {exercise.target_sets} × {exercise.target_rep_min}–{exercise.target_rep_max}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 font-medium text-accent-primary">
                      <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      {isTelugu ? 'ఎలా చేయాలి?' : 'How to do it'}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ExerciseGuideSheet
        machine={guideRow?.machine || null}
        exerciseName={guideRow?.exercise.exercise_name}
        target={
          guideRow
            ? {
                sets: guideRow.exercise.target_sets,
                repMin: guideRow.exercise.target_rep_min,
                repMax: guideRow.exercise.target_rep_max,
                restSeconds: guideRow.exercise.rest_seconds,
              }
            : undefined
        }
        language={isTelugu ? 'te' : 'en'}
        onClose={closeGuide}
      />
    </section>
  );
}
