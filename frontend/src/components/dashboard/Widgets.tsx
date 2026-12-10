'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, Dumbbell, Heart, Minus, Pencil, Plus } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DotNumber } from '@/components/dashboard/DotNumber';

/** Card shell: staggered rise-in; `i` sets the order on screen. */
export function Widget({
  i,
  className = '',
  children,
  label,
}: {
  i: number;
  className?: string;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <article
      aria-label={label}
      className={`widget-in rounded-[28px] ${className}`}
      style={{ '--i': i } as React.CSSProperties}
    >
      {children}
    </article>
  );
}

export function MicroLabel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <p className={`text-[11px] font-medium uppercase tracking-[0.04em] ${className}`}>{children}</p>;
}

/* ── Today's session (reference: "HIKING 100 m START") ─────────────────── */

export function TodaySessionTile({
  i,
  title,
  minutes,
  state,
}: {
  i: number;
  title: string;
  minutes: number;
  state: 'planned' | 'done' | 'rest' | 'none';
}) {
  const cta = { planned: 'Start', done: 'Review', rest: 'Walk', none: 'Plan' }[state];
  const href = state === 'none' ? '/workouts/plan' : '/workouts/active';
  return (
    <Widget i={i} label="Today's session" className="bento-card flex aspect-square flex-col items-center justify-between p-3.5 text-center">
      <MicroLabel className="max-w-full truncate text-accent-lime">{state === 'rest' ? 'Recovery' : title}</MicroLabel>
      {minutes > 0 ? (
        <p className="leading-none">
          <DotNumber value={minutes} className="text-[46px] text-ink-primary" />
          <span className="ml-1 text-lg text-ink-muted">min</span>
        </p>
      ) : (
        <p className="font-dot text-[46px] leading-none text-ink-muted">—</p>
      )}
      <Link
        href={href}
        className="pill-lime btn-press flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full text-sm font-medium uppercase tracking-[0.04em]"
      >
        {state === 'done' ? <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" /> : null}
        {cta}
      </Link>
    </Widget>
  );
}

/* ── Water (reference: "– 10.00 + KM  START SESSION") ─────────────────── */

export function WaterTile({
  i,
  liters,
  target,
  onAdd,
}: {
  i: number;
  liters: number;
  target: number;
  onAdd: (deltaLiters: number) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const pct = Math.min(100, Math.round((liters / Math.max(target, 0.1)) * 100));
  async function change(delta: number) {
    setBusy(true);
    try {
      await onAdd(delta);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Widget i={i} label="Water" className="bento-card flex aspect-square flex-col items-center justify-between p-3.5 text-center">
      <MicroLabel className="text-ink-secondary">Water</MicroLabel>
      <div className="flex w-full items-center justify-between gap-1">
        <button
          type="button"
          disabled={busy || liters <= 0}
          onClick={() => change(-0.25)}
          aria-label="Remove one glass of water"
          className="btn-press flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-primary text-accent-onPrimary disabled:opacity-30"
        >
          <Minus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
        </button>
        <div className="leading-none">
          <DotNumber value={liters} decimals={2} className="text-[28px] text-ink-primary" />
          <p className="mt-1 text-xs text-ink-muted">L</p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => change(0.25)}
          aria-label="Add one glass of water"
          className="btn-press flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-primary text-accent-onPrimary disabled:opacity-30"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
      <div
        className="relative flex min-h-[44px] w-full items-center justify-center overflow-hidden rounded-full border border-white/15 bg-elevated text-sm"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${pct}% of today's ${target} L water goal`}
      >
        <span
          className="absolute inset-y-0 left-0 w-full origin-left bg-accent-primary opacity-30 transition-transform duration-500 ease-out"
          style={{ transform: `scaleX(${pct / 100})` }}
          aria-hidden="true"
        />
        <span className="relative font-medium uppercase tracking-[0.04em] text-ink-primary">
          Goal {target} L
        </span>
      </div>
    </Widget>
  );
}

/* ── Gym streak (reference: lime dot clusters under M T W T F S S) ─────── */

export function GymStreakTile({
  i,
  week,
}: {
  i: number;
  week: { iso: string; label: string; exercises: number }[];
}) {
  const trained = week.filter((d) => d.exercises > 0).length;
  return (
    <Widget
      i={i}
      label={`Gym streak: trained ${trained} of 7 days this week`}
      className="bento-card flex aspect-square flex-col items-center justify-between p-3.5 text-center"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-elevated text-accent-primary">
        <Dumbbell className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      </span>
      <div>
        <p className="text-lg leading-tight text-ink-primary">Gym streak</p>
        <p className="font-dot text-base text-ink-muted">{trained}/7</p>
      </div>
      <div className="grid w-full grid-cols-7 gap-0.5 border-t border-white/10 pt-2" aria-hidden="true">
        {week.map((day, col) => (
          <div key={day.iso} className="flex flex-col items-center gap-1">
            <span className="text-[10px] text-ink-secondary">{day.label}</span>
            <span className="grid grid-cols-2 gap-[2px]">
              {[0, 1, 2, 3].map((dot) => (
                <span
                  key={dot}
                  className={`dot-in h-[7px] w-[7px] rounded-full ${dot < Math.min(4, day.exercises) ? 'bg-accent-lime' : 'bg-white/[0.12]'}`}
                  style={{ '--d': col * 4 + dot } as React.CSSProperties}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
    </Widget>
  );
}

/* ── Steps + streak (reference: white "TOTAL STEPS / STREAK" card) ─────── */

export function StepsTile({
  i,
  steps,
  target,
  streak,
  source,
  onSave,
}: {
  i: number;
  steps: number;
  target: number;
  streak: number;
  source: string;
  onSave: (steps: number) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(draft);
    if (!Number.isFinite(n) || n < 0) return;
    await onSave(Math.round(n));
    setEditing(false);
    setDraft('');
  }
  return (
    <Widget i={i} label="Steps" className="flex aspect-square flex-col justify-between bg-bento-whiteBg p-4 text-bento-whiteInk">
      <div>
        <div className="flex items-center justify-between">
          <MicroLabel className="text-black/55">Total steps</MicroLabel>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            aria-label="Edit today's steps"
            className="btn-press -mr-1 flex h-7 w-7 items-center justify-center rounded-full text-black/50"
          >
            <Pencil className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        {editing ? (
          <form onSubmit={submit} className="mt-1 flex gap-1.5">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              autoFocus
              aria-label="Steps today"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={String(steps)}
              className="w-full min-w-0 rounded-lg bg-black/5 px-2 font-dot text-xl"
            />
            <button type="submit" className="btn-press rounded-lg bg-black px-2.5 text-xs font-medium text-white">
              Save
            </button>
          </form>
        ) : (
          <DotNumber value={steps} grouped className="mt-1 block text-[34px] leading-none" />
        )}
        <p className="mt-1 text-[11px] text-black/45">
          {Math.min(100, Math.round((steps / Math.max(1, target)) * 100))}% of {target.toLocaleString('en-IN')} · {source}
        </p>
      </div>
      <div>
        <MicroLabel className="text-black/55">Streak</MicroLabel>
        <p className="mt-1 font-dot text-[30px] uppercase leading-none">
          {streak} {streak === 1 ? 'day' : 'days'}
        </p>
      </div>
    </Widget>
  );
}

/* ── Heart rate (reference: AVG / RANGE over pink bars + lime avg line) ─── */

export function HeartRateCard({
  i,
  week,
  sleepHours,
  onSave,
}: {
  i: number;
  week: { date: string; bpm: number | null }[];
  sleepHours: number | null;
  onSave: (sleepHours?: number, restingHr?: number) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [sleep, setSleep] = useState(sleepHours != null ? String(sleepHours) : '');
  const [hr, setHr] = useState('');
  const values = week.flatMap((d) => (d.bpm != null ? [d.bpm] : []));
  const avg = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
  const min = values.length ? Math.min(...values) : null;
  const max = values.length ? Math.max(...values) : null;
  // Axis tops out at the next 25 above the highest reading so bars keep headroom.
  const scaleMax = Math.max(100, Math.ceil(((max ?? 0) + 10) / 25) * 25);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await onSave(sleep.trim() ? Number(sleep) : undefined, hr.trim() ? Math.round(Number(hr)) : undefined);
    setEditing(false);
    setHr('');
  }

  return (
    <Widget i={i} label="Heart rate" className="col-span-2 bento-card space-y-5 p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-elevated text-accent-primary">
            <Heart className="h-5 w-5" fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-xl leading-tight text-ink-primary">Heart rate</h2>
            <p className="text-sm text-ink-muted">
              {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
          aria-label="Log resting heart rate and sleep"
          className="btn-press flex h-10 w-10 items-center justify-center rounded-full bg-elevated text-ink-secondary"
        >
          <Plus className={`h-4 w-4 transition-transform duration-200 ease-out ${editing ? 'rotate-45' : ''}`} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {editing ? (
        <form onSubmit={submit} className="sheet-enter grid grid-cols-[1fr_1fr_auto] gap-2">
          <input
            type="number"
            inputMode="numeric"
            aria-label="Resting heart rate in bpm"
            placeholder="Resting bpm"
            value={hr}
            onChange={(e) => setHr(e.target.value)}
            className="min-h-[44px] rounded-xl border border-subtle bg-elevated px-3 font-dot text-lg text-ink-primary"
          />
          <input
            type="number"
            step="0.1"
            inputMode="decimal"
            aria-label="Sleep hours last night"
            placeholder="Sleep h"
            value={sleep}
            onChange={(e) => setSleep(e.target.value)}
            className="min-h-[44px] rounded-xl border border-subtle bg-elevated px-3 font-dot text-lg text-ink-primary"
          />
          <button type="submit" className="btn-press rounded-xl bg-accent-primary px-4 text-sm font-medium text-accent-onPrimary">
            Save
          </button>
        </form>
      ) : null}

      <dl className="grid grid-cols-3 gap-3">
        {(
          [
            ['Avg', avg != null ? String(avg) : '—', 'bpm'],
            ['Range', min != null ? (min === max ? String(min) : `${min}-${max}`) : '—', 'bpm'],
            ['Sleep', sleepHours != null ? String(sleepHours) : '—', 'h'],
          ] as const
        ).map(([label, value, unit]) => (
          <div key={label}>
            <dt className="text-[11px] font-medium uppercase tracking-[0.04em] text-ink-muted">{label}</dt>
            <dd className="mt-1 whitespace-nowrap font-dot text-[24px] leading-none text-ink-primary">
              {value}
              {value !== '—' ? <span className="ml-0.5 font-dot text-[10px] uppercase text-ink-muted">{unit}</span> : null}
            </dd>
          </div>
        ))}
      </dl>

      {values.length ? (
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <div className="relative h-36" role="img" aria-label={`Resting heart rate logged on ${values.length} of the last 7 days`}>
            {avg != null ? (
              <div
                className="absolute inset-x-0 z-10 border-t border-accent-lime opacity-80"
                style={{ bottom: `${(avg / scaleMax) * 100}%` }}
                aria-hidden="true"
              >
                <span className="absolute -right-1 -top-[5px] h-2.5 w-2.5 rounded-full bg-accent-lime" />
              </div>
            ) : null}
            <div className="flex h-full items-end gap-2.5">
              {week.map((d, idx) => (
                <div key={d.date} className="flex h-full flex-1 flex-col justify-end">
                  <span
                    title={d.bpm != null ? `${d.date}: ${d.bpm} bpm` : `${d.date}: not logged`}
                    className={`bar-grow block w-full rounded-t-[6px] ${d.bpm != null ? 'bg-accent-pink' : 'bg-white/[0.08]'}`}
                    style={{ height: d.bpm != null ? `${(d.bpm / scaleMax) * 100}%` : '6%', '--d': idx } as React.CSSProperties}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="flex h-36 flex-col justify-between text-right text-[10px] text-ink-muted" aria-hidden="true">
            {[scaleMax, Math.round(scaleMax / 2), 0].map((v) => (
              <span key={v} className="font-dot">
                {v} <span className="text-[8px] uppercase">bpm</span>
              </span>
            ))}
          </div>
          <div className="col-span-2 -mt-1 flex gap-2.5 pr-[44px] text-center text-[10px] text-ink-muted" aria-hidden="true">
            {week.map((d) => (
              <span key={d.date} className="flex-1">
                {new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'narrow' })}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-muted">
          Log your resting heart rate each morning to see your weekly trend.
        </p>
      )}
    </Widget>
  );
}

/* ── Progress (reference: pink card, black dot matrix, MON–SUN rows) ───── */

export const PROGRESS_GROUPS = ['Steps', 'Water', 'Train', 'Meals', 'Sleep'] as const;

export function ProgressCard({
  i,
  rows,
}: {
  i: number;
  /** One row per weekday; levels are 0–3 per group, -1 for days still ahead. */
  rows: { day: string; levels: number[] }[];
}) {
  return (
    <Widget i={i} label="Weekly progress" className="col-span-2 bg-bento-pinkBg p-5 text-bento-whiteInk">
      <h2 className="text-xl leading-tight">Progress</h2>
      <div className="mt-4 space-y-[5px]">
        {rows.map((row, r) => (
          <div key={row.day} className="flex items-center gap-2">
            <div className="grid flex-1 gap-[4px]" style={{ gridTemplateColumns: 'repeat(15, minmax(0, 1fr))' }}>
              {row.levels.flatMap((level, g) =>
                [0, 1, 2].map((dot) => (
                  <span
                    key={`${g}-${dot}`}
                    className={`dot-in aspect-square rounded-full ${dot < level ? 'bg-bento-whiteInk' : 'bg-white'}`}
                    style={{ '--d': r * 15 + g * 3 + dot } as React.CSSProperties}
                  />
                ))
              )}
            </div>
            <span className="w-8 text-right text-[11px] font-medium uppercase">{row.day}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex pr-10 text-[10px] font-medium uppercase tracking-[0.04em]">
        {PROGRESS_GROUPS.map((g) => (
          <span key={g} className="flex-1">
            {g}
          </span>
        ))}
      </div>
    </Widget>
  );
}

/* ── Nutrition ─────────────────────────────────────────────────────────── */

export function NutritionCard({
  i,
  eaten,
  target,
  macros,
  meals,
  creatine,
}: {
  i: number;
  eaten: number;
  target: number;
  macros: { label: string; value: number; target: number }[];
  meals: { id: string; slot: string; kcal: number }[];
  creatine: { allowed: boolean; taken: boolean; onToggle: () => void } | null;
}) {
  const pct = Math.min(100, Math.round((eaten / Math.max(1, target)) * 100));
  return (
    <Widget i={i} label="Nutrition" className="col-span-2 bento-card space-y-5 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <MicroLabel className="text-ink-muted">Calories today</MicroLabel>
          <p className="mt-1 leading-none">
            <DotNumber value={eaten} grouped className="text-[44px] text-ink-primary" />
            <span className="ml-2 font-dot text-base text-ink-muted">/ {target.toLocaleString('en-IN')} kcal</span>
          </p>
        </div>
        <Link
          href="/log/meal"
          className="btn-press inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-accent-primary px-4 text-sm font-medium text-accent-onPrimary"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
          Log meal
        </Link>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
        <div
          className="h-full origin-left rounded-full bg-accent-primary transition-transform duration-700 ease-out"
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>

      <dl className="grid grid-cols-3 gap-3">
        {macros.map((m) => (
          <div key={m.label}>
            <dt className="text-[11px] font-medium uppercase tracking-[0.04em] text-ink-muted">{m.label}</dt>
            <dd className="mt-1 font-dot text-xl leading-none text-ink-primary">
              {m.value}
              <span className="text-sm text-ink-muted">/{m.target}g</span>
            </dd>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
              <div
                className="h-full origin-left rounded-full bg-accent-pink transition-transform duration-700 ease-out"
                style={{ transform: `scaleX(${Math.min(1, m.value / Math.max(1, m.target))})` }}
              />
            </div>
          </div>
        ))}
      </dl>

      {meals.length ? (
        <ul className="space-y-1.5 border-t border-white/10 pt-3" aria-label="Meals logged today">
          {meals.map((meal) => (
            <li key={meal.id} className="flex items-center justify-between text-sm">
              <span className="capitalize text-ink-secondary">{meal.slot}</span>
              <span className="font-dot text-ink-primary">{meal.kcal} kcal</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-white/10 pt-3 text-sm text-ink-muted">No meals logged yet today.</p>
      )}

      {creatine?.allowed ? (
        <button
          type="button"
          onClick={creatine.onToggle}
          aria-pressed={creatine.taken}
          className={`btn-press flex min-h-[44px] w-full items-center justify-between rounded-full border px-4 text-sm ${
            creatine.taken ? 'border-accent-lime text-accent-lime' : 'border-white/15 text-ink-secondary'
          }`}
        >
          <span>Creatine 5 g</span>
          <span className="font-dot uppercase">{creatine.taken ? 'Taken' : 'Not yet'}</span>
        </button>
      ) : null}
    </Widget>
  );
}

/* ── Weight ────────────────────────────────────────────────────────────── */

export function WeightCard({
  i,
  unit,
  latest,
  avg7d,
  target,
  chart,
  initialInput,
  onLog,
}: {
  i: number;
  unit: string;
  latest: number | null;
  avg7d: number | null;
  target: number;
  chart: { date: string; weight: number; avg: number | null }[];
  initialInput: string;
  onLog: (value: number) => Promise<void>;
}) {
  const [input, setInput] = useState(initialInput);
  const [saving, setSaving] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(input);
    if (!Number.isFinite(n) || n <= 0) return;
    setSaving(true);
    try {
      await onLog(n);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Widget i={i} label="Morning weight" className="col-span-2 bento-card space-y-4 p-5">
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            ['Today', latest],
            ['7d avg', avg7d],
            ['Target', target],
          ] as const
        ).map(([label, v]) => (
          <div key={label}>
            <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-ink-muted">{label}</p>
            <p className="mt-1 font-dot text-[26px] leading-none text-ink-primary">
              {v != null ? v : '—'}
              {v != null ? <span className="ml-1 font-dot text-sm text-ink-muted">{unit}</span> : null}
            </p>
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="flex gap-2">
        <input
          type="number"
          step="0.1"
          inputMode="decimal"
          aria-label={`Morning weight in ${unit}`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={unit}
          className="min-h-[44px] w-full rounded-xl border border-subtle bg-elevated px-3 font-dot text-lg text-ink-primary"
        />
        <button
          type="submit"
          disabled={saving}
          className="btn-press min-h-[44px] shrink-0 rounded-xl bg-accent-primary px-5 text-sm font-medium text-accent-onPrimary disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Log weigh-in'}
        </button>
      </form>

      {chart.length >= 2 ? (
        <div className="h-36 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="date" tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis domain={['auto', 'auto']} width={34} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  fontSize: 12,
                }}
              />
              <Line type="monotone" dataKey="weight" name={`Daily (${unit})`} stroke="var(--text-muted)" strokeWidth={1.5} dot={{ r: 2.5, fill: 'var(--text-secondary)' }} />
              <Line type="monotone" dataKey="avg" name={`7d avg (${unit})`} stroke="var(--accent-primary)" strokeWidth={2.5} dot={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-muted">
          Weigh in on two mornings to start your 7-day trend.
        </p>
      )}
    </Widget>
  );
}
