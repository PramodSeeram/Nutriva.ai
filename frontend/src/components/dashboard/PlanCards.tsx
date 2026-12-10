'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChefHat, ScanLine } from 'lucide-react';
import { MicroLabel, Widget } from '@/components/dashboard/Widgets';
import type { MealPlan } from '@/types/nutriva';

const DIET_LABEL = { veg: 'Vegetarian', eggetarian: 'Veg + eggs', non_veg: 'Non-veg' } as const;

function qty(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/* ── Today's meal plan: diet-type foods sized to the calorie target ─────── */

export function MealPlanCard({ i, plan, telugu }: { i: number; plan: MealPlan | null; telugu: boolean }) {
  if (!plan) {
    return (
      <Widget i={i} label="Meal plan" className="col-span-2 bento-card h-48 p-5">
        <MicroLabel className="text-ink-muted">Today&apos;s plan</MicroLabel>
      </Widget>
    );
  }
  const { basis } = plan;
  const fromScan = basis.bmr_method === 'katch_mcardle_scan';
  return (
    <Widget i={i} label="Today's meal plan" className="col-span-2 bento-card space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <MicroLabel className="text-ink-muted">Today&apos;s plan · {DIET_LABEL[plan.diet_type]}</MicroLabel>
          <p className="mt-1 font-dot text-[28px] leading-none text-ink-primary">
            {Math.round(plan.totals.calories).toLocaleString('en-IN')}
            <span className="ml-1.5 text-sm text-ink-muted">kcal</span>
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {Math.round(plan.totals.protein_g)} g protein · {Math.round(plan.totals.carbs_g)} g carbs ·{' '}
            {Math.round(plan.totals.fat_g)} g fat
          </p>
        </div>
        <Link
          href="/recipes"
          className="btn-press inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3.5 text-sm text-ink-primary"
        >
          <ChefHat className="h-4 w-4 text-accent-primary" strokeWidth={2} aria-hidden="true" />
          Recipes
        </Link>
      </div>

      <p className="text-xs leading-relaxed text-ink-muted">
        {fromScan ? (
          <>
            From your body scan: {basis.body_fat_percent}% body fat, {basis.lean_mass_kg} kg lean mass, BMR{' '}
            {basis.bmr?.toLocaleString('en-IN')} kcal.
          </>
        ) : (
          <>
            From weight, height and age (BMR {basis.bmr?.toLocaleString('en-IN')} kcal).{' '}
            <Link href="/scan" className="inline-flex items-center gap-1 text-accent-primary underline-offset-2 hover:underline">
              <ScanLine className="h-3 w-3" aria-hidden="true" />
              Add a body scan
            </Link>{' '}
            to plan from lean mass.
          </>
        )}
      </p>

      <ol className="divide-y divide-white/[0.07]">
        {plan.slots.map((slot) => (
          <li key={slot.slot} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium capitalize text-ink-primary">{slot.slot}</span>
              <span className="font-dot text-sm text-ink-muted">
                {Math.round(slot.totals.calories)} kcal · {Math.round(slot.totals.protein_g)}P
              </span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">
              {slot.items
                .map((it) => `${qty(it.quantity)} × ${telugu && it.name_te ? it.name_te : it.name_en.split(' (')[0]}`)
                .join(' · ')}
            </p>
          </li>
        ))}
      </ol>
      <p className="text-[11px] text-ink-muted">Quantities are servings as listed in the food log. Cooking oil is extra.</p>
    </Widget>
  );
}

/* ── Supplements: creatine + whey, dosed from weight and the protein gap ── */

export function SupplementsCard({
  i,
  plan,
  creatineTaken,
  wheyLoggedToday,
  onToggleCreatine,
  onLogWhey,
}: {
  i: number;
  plan: MealPlan | null;
  creatineTaken: boolean;
  wheyLoggedToday: number;
  onToggleCreatine: () => Promise<void> | void;
  onLogWhey?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  if (!plan) return null;
  const { creatine, whey, note } = plan.supplements;

  async function logWhey() {
    if (!onLogWhey) return;
    setBusy(true);
    try {
      await onLogWhey();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Widget i={i} label="Supplements" className="col-span-2 bento-card space-y-4 p-5">
      <MicroLabel className="text-ink-muted">Supplements</MicroLabel>
      {note ? <p className="text-sm text-ink-secondary">{note}</p> : null}

      {creatine.allowed ? (
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-base text-ink-primary">
              Creatine <span className="font-dot">{creatine.dose_g} g</span>
            </p>
            <p className="text-xs text-ink-muted">{creatine.timing}</p>
          </div>
          <button
            type="button"
            onClick={onToggleCreatine}
            aria-pressed={creatineTaken}
            className={`btn-press min-h-[44px] shrink-0 rounded-full px-4 text-sm font-medium ${
              creatineTaken ? 'pill-lime' : 'bg-accent-primary text-accent-onPrimary'
            }`}
          >
            {creatineTaken ? 'Taken' : 'Mark taken'}
          </button>
        </div>
      ) : null}

      {whey.allowed ? (
        <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-4">
          <div>
            <p className="text-base text-ink-primary">
              Whey{' '}
              {whey.scoops ? (
                <>
                  <span className="font-dot">
                    {wheyLoggedToday}/{whey.scoops}
                  </span>{' '}
                  <span className="text-sm text-ink-muted">{whey.scoops === 1 ? 'scoop' : 'scoops'}</span>
                </>
              ) : wheyLoggedToday ? (
                <span className="text-sm text-ink-muted">· {wheyLoggedToday} logged today</span>
              ) : null}
            </p>
            <p className="text-xs text-ink-muted">
              {whey.reason} {whey.scoops ? `Each scoop adds ${whey.protein_g_per_scoop} g.` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={logWhey}
            disabled={busy}
            className="btn-press min-h-[44px] shrink-0 rounded-full bg-accent-primary px-4 text-sm font-medium text-accent-onPrimary disabled:opacity-60"
          >
            {busy ? 'Logging…' : '+ 1 scoop'}
          </button>
        </div>
      ) : null}
    </Widget>
  );
}
