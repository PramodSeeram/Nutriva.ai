'use client';

import React from 'react';
import { Activity, HeartPulse, Lightbulb } from 'lucide-react';
import type { MuscleKey } from '@/types/nutriva';

export interface MuscleAnatomyCardProps {
  primaryMuscles: (MuscleKey | string)[];
  secondaryMuscles?: (MuscleKey | string)[];
  title?: string;
  subtitle?: string;
  formCue?: string | null;
  volumeByMuscle?: Record<string, number>;
  onMuscleSelect?: (muscle: MuscleKey) => void;
  compact?: boolean;
  /** Figures only: no card chrome, header, chips or cue (for embedding in other cards). */
  bare?: boolean;
  actionSlot?: React.ReactNode;
}

const MUSCLE_LABELS: Record<MuscleKey, string> = {
  chest: 'Chest',
  front_delts: 'Front Delts',
  side_delts: 'Side Delts',
  rear_delts: 'Rear Delts',
  lats: 'Lats',
  upper_back: 'Upper Back',
  biceps: 'Biceps',
  triceps: 'Triceps',
  core: 'Core',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  glutes: 'Glutes',
  adductors: 'Adductors',
  abductors: 'Abductors',
  calves: 'Calves',
  cardio_system: 'Cardio & Conditioning',
};

const TRANSITION_STYLE: React.CSSProperties = {
  transition:
    'fill 200ms cubic-bezier(0.23, 1, 0.32, 1), fill-opacity 200ms cubic-bezier(0.23, 1, 0.32, 1), stroke 200ms cubic-bezier(0.23, 1, 0.32, 1)',
};

export function formatMuscleLabel(key: string): string {
  return MUSCLE_LABELS[key as MuscleKey] || key.replace(/_/g, ' ');
}

export function MuscleAnatomyCard({
  primaryMuscles,
  secondaryMuscles = [],
  title = 'Muscle Activation',
  subtitle,
  formCue,
  volumeByMuscle,
  onMuscleSelect,
  compact = false,
  bare = false,
  actionSlot,
}: MuscleAnatomyCardProps) {
  const primarySet = new Set(primaryMuscles.map((m) => m.toLowerCase()));
  const secondarySet = new Set(
    secondaryMuscles.map((m) => m.toLowerCase()).filter((m) => !primarySet.has(m))
  );

  const getMuscleStyle = (muscle: MuscleKey): {
    fill: string;
    fillOpacity: number;
    stroke: string;
    strokeOpacity: number;
  } => {
    if (primarySet.has(muscle)) {
      return {
        fill: 'var(--accent-primary)',
        fillOpacity: 0.88,
        stroke: 'var(--accent-primary)',
        strokeOpacity: 1,
      };
    }
    if (secondarySet.has(muscle)) {
      return {
        fill: 'var(--accent-coral)',
        fillOpacity: 0.72,
        stroke: 'var(--accent-coral)',
        strokeOpacity: 0.95,
      };
    }
    return {
      fill: 'currentColor',
      fillOpacity: 0.08,
      stroke: 'currentColor',
      strokeOpacity: 0.22,
    };
  };

  const renderRegion = (
    muscle: MuscleKey,
    pathOrElement: 'path' | 'ellipse',
    props: Record<string, string | number>
  ) => {
    const paint = getMuscleStyle(muscle);
    const interactive = Boolean(onMuscleSelect);
    const commonProps = {
      ...props,
      fill: paint.fill,
      fillOpacity: paint.fillOpacity,
      stroke: paint.stroke,
      strokeOpacity: paint.strokeOpacity,
      strokeWidth: primarySet.has(muscle) || secondarySet.has(muscle) ? 1.35 : 0.85,
      style: TRANSITION_STYLE,
      className:
        [interactive && 'cursor-pointer', bare && primarySet.has(muscle) && 'muscle-pulse'].filter(Boolean).join(' ') ||
        undefined,
      role: interactive ? 'button' : undefined,
      tabIndex: interactive ? 0 : undefined,
      'aria-label': `${formatMuscleLabel(muscle)}${
        primarySet.has(muscle) ? ' (primary)' : secondarySet.has(muscle) ? ' (secondary)' : ''
      }`,
      onClick: interactive ? () => onMuscleSelect?.(muscle) : undefined,
      onKeyDown: interactive
        ? (e: React.KeyboardEvent<SVGElement>) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onMuscleSelect?.(muscle);
            }
          }
        : undefined,
    };

    if (pathOrElement === 'ellipse') {
      return <ellipse {...commonProps} />;
    }
    return <path {...commonProps} />;
  };

  const isCardioPrimary = primarySet.has('cardio_system');
  const isCardioSecondary = secondarySet.has('cardio_system');
  const uniqueChips = [
    ...Array.from(primarySet).map((m) => ({ key: m, tier: 'primary' as const })),
    ...Array.from(secondarySet).map((m) => ({ key: m, tier: 'secondary' as const })),
  ];

  return (
    <section
      aria-label={title}
      className={bare ? 'text-ink-primary' : `bento-card bento-squircle volt-rim-olive ${compact ? 'p-4' : 'p-5'} text-ink-primary`}
    >
      {bare ? null : (
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 shrink-0 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="font-sans text-base font-semibold tracking-tight text-ink-primary truncate">
              {title}
            </h3>
          </div>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-3 shrink-0 text-[11px] font-medium text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-primary" aria-hidden="true" />
            Primary
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-coral" aria-hidden="true" />
            Secondary
          </span>
        </div>
      </div>

      )}

      {/* Dual X-Ray Front & Back Anatomical Bay */}
      <div
        className={bare ? 'grid grid-cols-2 gap-3' : `mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-subtle bg-elevated/60 ${
          compact ? 'px-3 py-3' : 'px-4 py-4'
        }`}
      >
        {/* Front Silhouette */}
        <div className="flex flex-col items-center">
          <span className="mb-1.5 font-mono text-[11px] font-medium text-ink-muted">Front</span>
          <svg
            viewBox="0 0 180 340"
            className={`${compact ? 'h-44' : 'h-52'} w-full max-w-[155px] text-ink-primary`}
            role="img"
            aria-label="Front anatomical muscle diagram"
          >
            {/* Outer Translucent Body Shell */}
            <path
              d="M90 12c-9 0-16 7-16 17s7 17 16 17 16-7 16-17-7-17-16-17zm-12 37l-27 10c-8 3-13 10-15 19l-9 56c-1 6 3 11 8 12s10-3 12-9l8-46 5 49-5 58-4 84c0 6 4 11 10 11s10-5 11-11l7-73 5-28h12l5 28 7 73c1 6 5 11 11 11s10-5 10-11l-4-84-5-58 5-49 8 46c2 6 7 10 12 9s9-6 8-12l-9-56c-2-9-7-16-15-19l-27-10H78z"
              fill="currentColor"
              fillOpacity={0.04}
              stroke="currentColor"
              strokeOpacity={0.22}
              strokeWidth={1.2}
            />
            {/* X-Ray Sternum & Rib Reference */}
            <line
              x1="90"
              y1="56"
              x2="90"
              y2="132"
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
            {/* Chest */}
            {renderRegion('chest', 'path', {
              d: 'M62 66c8-3 19-3 26 2v27c-8 3-19 2-28-4-2-9-1-18 2-25z',
            })}
            {renderRegion('chest', 'path', {
              d: 'M118 66c-8-3-19-3-26 2v27c8 3 19 2 28-4 2-9 1-18-2-25z',
            })}
            {/* Front Delts */}
            {renderRegion('front_delts', 'ellipse', { cx: 53, cy: 70, rx: 9, ry: 12 })}
            {renderRegion('front_delts', 'ellipse', { cx: 127, cy: 70, rx: 9, ry: 12 })}
            {/* Side Delts */}
            {renderRegion('side_delts', 'ellipse', { cx: 45, cy: 73, rx: 6, ry: 11 })}
            {renderRegion('side_delts', 'ellipse', { cx: 135, cy: 73, rx: 6, ry: 11 })}
            {/* Biceps */}
            {renderRegion('biceps', 'ellipse', {
              cx: 45,
              cy: 102,
              rx: 6.5,
              ry: 16,
              transform: 'rotate(7 45 102)',
            })}
            {renderRegion('biceps', 'ellipse', {
              cx: 135,
              cy: 102,
              rx: 6.5,
              ry: 16,
              transform: 'rotate(-7 135 102)',
            })}
            {/* Core (Rectus + Obliques) */}
            {renderRegion('core', 'path', {
              d: 'M75 98h30c2 20 1 40-3 57H78c-4-17-5-37-3-57z',
            })}
            {/* Abductors (Outer Hip) */}
            {renderRegion('abductors', 'ellipse', { cx: 61, cy: 174, rx: 6, ry: 15 })}
            {renderRegion('abductors', 'ellipse', { cx: 119, cy: 174, rx: 6, ry: 15 })}
            {/* Adductors (Inner Thigh) */}
            {renderRegion('adductors', 'path', {
              d: 'M78 171c4 14 6 30 6 44-5-2-9-11-10-25 0-9 1-15 4-19z',
            })}
            {renderRegion('adductors', 'path', {
              d: 'M102 171c-4 14-6 30-6 44 5-2 9-11 10-25 0-9-1-15-4-19z',
            })}
            {/* Quads */}
            {renderRegion('quads', 'path', {
              d: 'M65 170c9-2 15 3 16 14 2 18-1 39-6 53-7 2-12-2-14-12-2-18-1-39 4-55z',
            })}
            {renderRegion('quads', 'path', {
              d: 'M115 170c-9-2-15 3-16 14-2 18 1 39 6 53 7 2 12-2 14-12 2-18 1-39-4-55z',
            })}
            {/* Calves (Anterior / Medial sweep) */}
            {renderRegion('calves', 'ellipse', { cx: 68, cy: 274, rx: 6.5, ry: 22 })}
            {renderRegion('calves', 'ellipse', { cx: 112, cy: 274, rx: 6.5, ry: 22 })}
            {/* Cardio Heart Indicator */}
            {isCardioPrimary || isCardioSecondary ? (
              <circle
                cx="97"
                cy="79"
                r="8"
                fill={isCardioPrimary ? 'var(--accent-primary)' : 'var(--accent-coral)'}
                fillOpacity={0.9}
                stroke="var(--bg-surface)"
                strokeWidth={1.5}
              />
            ) : null}
          </svg>
        </div>

        {/* Back Silhouette */}
        <div className="flex flex-col items-center">
          <span className="mb-1.5 font-mono text-[11px] font-medium text-ink-muted">Back</span>
          <svg
            viewBox="0 0 180 340"
            className={`${compact ? 'h-44' : 'h-52'} w-full max-w-[155px] text-ink-primary`}
            role="img"
            aria-label="Back anatomical muscle diagram"
          >
            {/* Outer Translucent Body Shell */}
            <path
              d="M90 12c-9 0-16 7-16 17s7 17 16 17 16-7 16-17-7-17-16-17zm-12 37l-27 10c-8 3-13 10-15 19l-9 56c-1 6 3 11 8 12s10-3 12-9l8-46 5 49-5 58-4 84c0 6 4 11 10 11s10-5 11-11l7-73 5-28h12l5 28 7 73c1 6 5 11 11 11s10-5 10-11l-4-84-5-58 5-49 8 46c2 6 7 10 12 9s9-6 8-12l-9-56c-2-9-7-16-15-19l-27-10H78z"
              fill="currentColor"
              fillOpacity={0.04}
              stroke="currentColor"
              strokeOpacity={0.22}
              strokeWidth={1.2}
            />
            {/* X-Ray Spine Line */}
            <line
              x1="90"
              y1="52"
              x2="90"
              y2="158"
              stroke="currentColor"
              strokeOpacity={0.16}
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
            {/* Upper Back / Traps & Rhomboids */}
            {renderRegion('upper_back', 'path', {
              d: 'M76 52h28l11 19-25 27-25-27 11-19z',
            })}
            {/* Rear Delts */}
            {renderRegion('rear_delts', 'ellipse', { cx: 54, cy: 71, rx: 9, ry: 11 })}
            {renderRegion('rear_delts', 'ellipse', { cx: 126, cy: 71, rx: 9, ry: 11 })}
            {/* Side Delts */}
            {renderRegion('side_delts', 'ellipse', { cx: 45, cy: 74, rx: 5.5, ry: 10 })}
            {renderRegion('side_delts', 'ellipse', { cx: 135, cy: 74, rx: 5.5, ry: 10 })}
            {/* Lats */}
            {renderRegion('lats', 'path', {
              d: 'M62 84l24 14-6 39c-9-3-16-10-19-20-3-11-2-23 1-33z',
            })}
            {renderRegion('lats', 'path', {
              d: 'M118 84l-24 14 6 39c9-3 16-10 19-20 3-11 2-23-1-33z',
            })}
            {/* Triceps */}
            {renderRegion('triceps', 'ellipse', {
              cx: 45,
              cy: 103,
              rx: 6.5,
              ry: 16,
              transform: 'rotate(7 45 103)',
            })}
            {renderRegion('triceps', 'ellipse', {
              cx: 135,
              cy: 103,
              rx: 6.5,
              ry: 16,
              transform: 'rotate(-7 135 103)',
            })}
            {/* Glutes */}
            {renderRegion('glutes', 'path', {
              d: 'M63 148c8-4 19-3 25 3v24c-8 4-20 2-27-5-2-8-1-16 2-22z',
            })}
            {renderRegion('glutes', 'path', {
              d: 'M117 148c-8-4-19-3-25 3v24c8 4 20 2 27-5 2-8 1-16-2-22z',
            })}
            {/* Hamstrings */}
            {renderRegion('hamstrings', 'path', {
              d: 'M65 182c8-2 15 1 17 11 2 18 0 36-5 47-7 2-13-1-15-10-2-17-1-34 3-48z',
            })}
            {renderRegion('hamstrings', 'path', {
              d: 'M115 182c-8-2-15 1-17 11-2 18 0 36 5 47 7 2 13-1 15-10 2-17 1-34-3-48z',
            })}
            {/* Calves (Gastrocnemius) */}
            {renderRegion('calves', 'ellipse', { cx: 68, cy: 274, rx: 8, ry: 24 })}
            {renderRegion('calves', 'ellipse', { cx: 112, cy: 274, rx: 8, ry: 24 })}
          </svg>
        </div>
      </div>

      {/* Cardio pill if active */}
      {!bare && (isCardioPrimary || isCardioSecondary) ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-subtle bg-elevated/80 px-3 py-2 text-xs text-ink-secondary">
          <HeartPulse className="h-4 w-4 text-accent-coral shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Cardiovascular &amp; aerobic conditioning load active</span>
        </div>
      ) : null}

      {/* Active Muscle Chips */}
      {bare ? null : uniqueChips.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {uniqueChips.map(({ key, tier }) => {
            const vol = volumeByMuscle?.[key];
            return (
              <span
                key={key}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                  tier === 'primary'
                    ? 'border-accent-primary bg-elevated text-ink-primary'
                    : 'border-subtle bg-elevated text-ink-secondary'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    tier === 'primary' ? 'bg-accent-primary' : 'bg-accent-coral'
                  }`}
                  aria-hidden="true"
                />
                <span>{formatMuscleLabel(key)}</span>
                {typeof vol === 'number' && vol > 0 ? (
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {vol}s
                  </span>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-xs text-ink-muted">
          Select or add exercises to preview targeted muscle groups.
        </p>
      )}

      {/* Nested Frosted Form Cue Box */}
      {formCue && !bare ? (
        <div className="mt-3 rounded-xl border border-subtle bg-elevated/90 px-3.5 py-2.5">
          <div className="flex items-start gap-2.5">
            <Lightbulb
              className="mt-0.5 h-4 w-4 shrink-0 text-accent-primary"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-ink-muted">Form cue</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">{formCue}</p>
            </div>
          </div>
        </div>
      ) : null}

      {actionSlot ? <div className="mt-3">{actionSlot}</div> : null}
    </section>
  );
}
