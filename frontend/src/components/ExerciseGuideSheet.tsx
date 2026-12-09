'use client';

import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Timer, Wind, X } from 'lucide-react';
import { MuscleAnatomyCard } from '@/components/MuscleAnatomyCard';
import type { GymMachine } from '@/types/nutriva';

export interface ExerciseGuideTarget {
  sets: number;
  repMin: number;
  repMax: number;
  restSeconds: number;
}

interface ExerciseGuideSheetProps {
  machine: GymMachine | null;
  exerciseName?: string;
  target?: ExerciseGuideTarget;
  onClose: () => void;
}

function StepList({ items, startIndex = 0 }: { items: string[]; startIndex?: number }) {
  return (
    <ol className="space-y-2">
      {items.map((text, idx) => (
        <li
          key={text}
          className="guide-step flex items-start gap-3"
          style={{ '--i': startIndex + idx } as React.CSSProperties}
        >
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-primary font-mono text-[11px] font-semibold tabular-nums text-accent-onPrimary">
            {idx + 1}
          </span>
          <span className="text-sm leading-relaxed text-ink-secondary">{text}</span>
        </li>
      ))}
    </ol>
  );
}

export function ExerciseGuideSheet({ machine, exerciseName, target, onClose }: ExerciseGuideSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!machine) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [machine, onClose]);

  if (!machine) return null;
  const guide = machine.guide;
  const isCardio = machine.load_mode === 'cardio';
  const title = exerciseName || machine.name;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-guide-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm overscroll-contain"
    >
      <div className="sheet-enter w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-[26px] border border-subtle bg-surface p-5 pb-8 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-mono text-accent-primary">{machine.brand} · How to</p>
            <h2 id="exercise-guide-title" className="mt-1 font-display text-2xl font-semibold leading-tight text-ink-primary">
              {title}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-elevated text-ink-secondary"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {target || guide?.tempo ? (
          <dl className="grid grid-cols-3 gap-2 rounded-2xl border border-subtle bg-elevated/60 p-3 text-center">
            {target && !isCardio ? (
              <>
                <div>
                  <dt className="text-[11px] text-ink-muted">Sets × reps</dt>
                  <dd className="font-mono text-sm tabular-nums text-ink-primary">
                    {target.sets} × {target.repMin}–{target.repMax}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-muted">Rest</dt>
                  <dd className="font-mono text-sm tabular-nums text-ink-primary">{target.restSeconds}s</dd>
                </div>
              </>
            ) : null}
            {guide?.tempo ? (
              <div className={target && !isCardio ? '' : 'col-span-3'}>
                <dt className="text-[11px] text-ink-muted">Tempo</dt>
                <dd className="font-mono text-sm text-ink-primary">{guide.tempo}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {machine.primary_muscles.length > 0 ? (
          <MuscleAnatomyCard
            title="Muscles worked"
            primaryMuscles={machine.primary_muscles}
            secondaryMuscles={machine.secondary_muscles}
            compact
          />
        ) : null}

        {guide ? (
          <>
            <section aria-labelledby="guide-setup" className="space-y-2.5">
              <h3 id="guide-setup" className="text-sm font-semibold text-ink-primary">Set up</h3>
              <StepList items={guide.setup} />
            </section>

            <section aria-labelledby="guide-steps" className="space-y-2.5">
              <h3 id="guide-steps" className="text-sm font-semibold text-ink-primary">How to do it</h3>
              <StepList items={guide.steps} startIndex={guide.setup.length} />
            </section>

            <div className="flex items-start gap-3 rounded-2xl border border-subtle bg-elevated/60 p-3.5">
              <Wind className="mt-0.5 h-4 w-4 shrink-0 text-accent-voice" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-sm text-ink-secondary">{guide.breathing}</p>
            </div>

            <section aria-labelledby="guide-avoid" className="space-y-2">
              <h3 id="guide-avoid" className="text-sm font-semibold text-ink-primary">Avoid</h3>
              <ul className="space-y-2">
                {guide.mistakes.map((m) => (
                  <li key={m} className="flex items-start gap-2.5 text-sm text-ink-secondary">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent-warning" strokeWidth={1.75} aria-hidden="true" />
                    <span>{m}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : (
          <p className="flex items-start gap-2.5 rounded-2xl border border-dashed border-subtle p-4 text-sm text-ink-muted">
            <Timer className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            Custom exercise — no guide yet. Move slowly through a pain-free range and stop 1–2 reps before failure.
          </p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="btn-press w-full min-h-[48px] rounded-full bg-accent-primary text-sm font-semibold text-accent-onPrimary"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
