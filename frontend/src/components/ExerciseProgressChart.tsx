'use client';

import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MoonStar, TrendingUp, Trophy } from 'lucide-react';
import { convertWeight } from '@/lib/units';
import type {
  ExerciseProgressPoint,
  OverloadRecommendation,
  RecoveryBannerResponse,
  WeightUnit,
} from '@/types/nutriva';

export interface ExerciseProgressChartProps {
  points: ExerciseProgressPoint[];
  unit: WeightUnit;
  overload?: OverloadRecommendation | null;
  sleepBanner?: RecoveryBannerResponse | null;
}

type MetricTab = 'e1rm' | 'best' | 'volume';

const METRIC_LABELS: Record<MetricTab, string> = {
  e1rm: 'Est. 1RM',
  best: 'Heaviest Set',
  volume: 'Session Volume',
};

function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric' }).format(dt);
}

export function ExerciseProgressChart({
  points,
  unit,
  overload,
  sleepBanner,
}: ExerciseProgressChartProps) {
  const [metric, setMetric] = useState<MetricTab>('e1rm');

  const chartData = useMemo(() => {
    const ordered = [...points].sort(
      (a, b) => new Date(a.logged_at).getTime() - new Date(b.logged_at).getTime()
    );
    return ordered.map((pt) => {
      const e1rm = convertWeight(pt.estimated_1rm_kg || 0, 'kg', unit, 1);
      const best = convertWeight(pt.best_set_weight_kg || 0, 'kg', unit, 1);
      const volume = convertWeight(pt.total_volume_kg || 0, 'kg', unit, 0);
      const value = metric === 'e1rm' ? e1rm : metric === 'best' ? best : volume;
      return {
        dateLabel: formatShortDate(pt.logged_at || pt.date),
        fullDate: pt.logged_at || pt.date,
        value,
        isPr: Boolean(pt.is_pr),
        setsCount: pt.total_working_sets,
      };
    });
  }, [points, unit, metric]);

  const showSleepOverride = Boolean(
    sleepBanner?.sleep_override_active || overload?.sleep_override_active
  );
  const sleepHours = sleepBanner?.sleep_hours ?? overload?.sleep_hours;

  const overloadWeight =
    overload &&
    (unit === 'lbs' ? overload.recommended_weight_lbs : overload.recommended_weight_kg);
  const overloadDelta =
    overload && (unit === 'lbs' ? overload.delta_lbs : overload.delta_kg);

  return (
    <section aria-label="Exercise progression charts" className="space-y-3">
      {/* < 5.5h Sleep Recovery Override Banner */}
      {showSleepOverride ? (
        <div
          role="status"
          className="bento-card flex items-start gap-3 border-accent-warning/40 bg-accent-warning/10 p-3.5 text-ink-primary"
        >
          <MoonStar
            className="mt-0.5 h-5 w-5 shrink-0 text-accent-warning"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-accent-warning">
              Sleep recovery override active
              {typeof sleepHours === 'number' ? ` (${sleepHours.toFixed(1)}h sleep)` : ''}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
              {sleepBanner?.message ||
                overload?.reason ||
                'Under 5.5h sleep detected — target load reduced by 15% today to protect CNS and joints.'}
            </p>
          </div>
        </div>
      ) : null}

      {/* Progressive Overload Target Pill */}
      {overload ? (
        <div className="bento-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <TrendingUp
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                overload.action === 'increase'
                  ? 'text-accent-success'
                  : overload.action === 'recovery_reduce' || overload.action === 'deload'
                    ? 'text-accent-warning'
                    : 'text-accent-primary'
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-muted">Next session target</p>
              <p className="mt-0.5 text-sm font-semibold text-ink-primary">{overload.reason}</p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-accent-primary/40 bg-accent-primary/15 px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-ink-primary">
            <span>
              {typeof overloadWeight === 'number' ? overloadWeight.toFixed(1) : '0.0'} {unit}
            </span>
            {typeof overloadDelta === 'number' && overloadDelta !== 0 ? (
              <span
                className={
                  overloadDelta > 0 ? 'text-accent-success' : 'text-accent-warning'
                }
              >
                ({overloadDelta > 0 ? `+${overloadDelta.toFixed(1)}` : overloadDelta.toFixed(1)}{' '}
                {unit})
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Main Chart Card */}
      <div className="bento-card bento-squircle p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-ink-primary">
              {METRIC_LABELS[metric]}
            </h3>
            <p className="text-xs text-ink-muted">
              Converted live to {unit} from canonical kg logs
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Chart metric"
            className="inline-flex rounded-xl border border-subtle bg-elevated p-0.5"
          >
            {(['e1rm', 'best', 'volume'] as MetricTab[]).map((tab) => {
              const active = metric === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMetric(tab)}
                  className={`min-h-[32px] rounded-lg px-2.5 text-xs font-medium transition-colors duration-150 ${
                    active
                      ? 'bg-accent-primary text-accent-onPrimary font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {METRIC_LABELS[tab]}
                </button>
              );
            })}
          </div>
        </div>

        {chartData.length === 0 ? (
          <div className="mt-6 flex h-44 flex-col items-center justify-center rounded-2xl border border-dashed border-subtle bg-elevated/40 px-4 text-center">
            <Trophy className="h-6 w-6 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-ink-secondary">
              No sessions logged for this machine yet
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Log your first workout set to unlock 1RM, working set, and volume curves.
            </p>
          </div>
        ) : (
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="voltMetricFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fill: '#8492a6', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#8492a6', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0e1114',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: 12,
                    color: '#f8fafc',
                    fontSize: 12,
                  }}
                  formatter={(value: number | string) => [
                    `${value} ${unit}`,
                    METRIC_LABELS[metric],
                  ]}
                  labelFormatter={(label) => `Session · ${label}`}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="var(--accent-primary)"
                  strokeWidth={2.25}
                  fill="url(#voltMetricFill)"
                  dot={(dotProps) => {
                    const { cx, cy, payload, index } = dotProps;
                    if (typeof cx !== 'number' || typeof cy !== 'number') return <g key={index} />;
                    if (payload?.isPr) {
                      return (
                        <circle
                          key={`pr-${index}`}
                          cx={cx}
                          cy={cy}
                          r={5}
                          fill="#22C55E"
                          stroke="var(--bg-surface)"
                          strokeWidth={1.75}
                        />
                      );
                    }
                    return (
                      <circle
                        key={`pt-${index}`}
                        cx={cx}
                        cy={cy}
                        r={3}
                        fill="var(--accent-primary)"
                        stroke="var(--bg-surface)"
                        strokeWidth={1}
                      />
                    );
                  }}
                  activeDot={{ r: 6, fill: 'var(--accent-primary)', stroke: 'var(--bg-surface)', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
