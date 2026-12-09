'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Droplet, X } from 'lucide-react';
import type {
  FoodItem,
  MealAnalysisResponse,
  MealSlot,
  OilLevel,
} from '@/types/nutriva';

interface OilConfirmSheetProps {
  open: boolean;
  mealSlot: MealSlot;
  analysis: MealAnalysisResponse;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    oil_level: OilLevel;
    oil_tsp: number;
    portion_multiplier: number;
    items: FoodItem[];
  }) => Promise<void>;
}

const OIL_OPTIONS: { level: OilLevel; label: string; tsp: number }[] = [
  { level: 'none', label: 'None', tsp: 0 },
  { level: 'low', label: 'Low', tsp: 0.5 },
  { level: 'medium', label: 'Medium', tsp: 1.5 },
  { level: 'high', label: 'High', tsp: 3.0 },
];

const PORTION_OPTIONS = [0.5, 1.0, 1.5];

export function OilConfirmSheet({
  open,
  mealSlot,
  analysis,
  submitting,
  onClose,
  onConfirm,
}: OilConfirmSheetProps) {
  const [oilLevel, setOilLevel] = useState<OilLevel>(
    analysis.suggested_oil_level || 'low'
  );
  const [oilTsp, setOilTsp] = useState<number>(
    analysis.suggested_oil_tsp ?? 0.5
  );
  const [portion, setPortion] = useState<number>(1.0);

  const liveTotals = useMemo(() => {
    const oilCalories = oilTsp * 45;
    const oilFat = oilTsp * 5;
    const calories = Math.round(analysis.base_calories * portion + oilCalories);
    const protein = Number((analysis.base_protein_g * portion).toFixed(1));
    const carbs = Number((analysis.base_carbs_g * portion).toFixed(1));
    const fat = Number((analysis.base_fat_g * portion + oilFat).toFixed(1));
    return { calories, protein, carbs, fat, oilCalories };
  }, [analysis, oilTsp, portion]);

  if (!open) return null;

  const warnings =
    analysis.guardrail_warnings || analysis.guardrails?.warnings || [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="oil-confirm-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm overscroll-contain"
    >
      <div className="sheet-enter w-full max-w-md rounded-t-[26px] border border-subtle bg-surface p-5 pb-7 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-accent-primary">
              Confirm {mealSlot} · Oil & Portion
            </p>
            <h2
              id="oil-confirm-title"
              className="font-display text-2xl font-semibold text-ink-primary"
            >
              Adjust cooking oil before saving
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation sheet"
            className="btn-press rounded-full bg-elevated p-2 text-ink-secondary"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Detected Items */}
        <div className="rounded-md border border-subtle bg-elevated/70 p-3 space-y-1.5">
          {analysis.items.map((item, idx) => (
            <div
              key={`${item.id}-${idx}`}
              className="flex items-center justify-between text-xs"
            >
              <span className="text-ink-primary font-medium truncate pr-2">
                {(item.quantity || 1) * portion}× {item.name_en}
              </span>
              <span className="font-mono tabular-nums text-ink-secondary shrink-0">
                {Math.round(item.calories * (item.quantity || 1) * portion)} kcal ·{' '}
                {Number((item.protein_g * (item.quantity || 1) * portion).toFixed(1))}g P
              </span>
            </div>
          ))}
        </div>

        {analysis.clarifying_question && (
          <div className="rounded-md border border-accent-warning/40 bg-accent-warning/10 p-3 text-xs text-ink-primary">
            <p className="font-semibold text-accent-warning">Quick check</p>
            <p className="mt-0.5">{analysis.clarifying_question}</p>
          </div>
        )}

        {/* 1-Tap Oil Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
              <Droplet className="w-3.5 h-3.5 text-accent-warning" aria-hidden="true" />
              <span>Cooking oil / ghee</span>
            </span>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              +{Math.round(liveTotals.oilCalories)} kcal
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {OIL_OPTIONS.map((opt) => {
              const active = oilLevel === opt.level;
              return (
                <button
                  key={opt.level}
                  type="button"
                  onClick={() => {
                    setOilLevel(opt.level);
                    setOilTsp(opt.tsp);
                  }}
                  className={`btn-press min-h-[48px] rounded-md border px-2 py-1.5 text-center ${
                    active
                      ? 'border-accent-primary bg-accent-primary text-accent-onPrimary font-semibold'
                      : 'border-subtle bg-elevated text-ink-primary'
                  }`}
                >
                  <p className="text-xs leading-tight">{opt.label}</p>
                  <p className="font-mono text-[11px] opacity-80 tabular-nums">
                    {opt.tsp} tsp
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Portion Multiplier */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-ink-secondary block">
            Portion size
          </span>
          <div className="grid grid-cols-3 gap-2">
            {PORTION_OPTIONS.map((mult) => {
              const active = portion === mult;
              return (
                <button
                  key={mult}
                  type="button"
                  onClick={() => setPortion(mult)}
                  className={`btn-press min-h-[44px] rounded-md border font-mono text-sm tabular-nums ${
                    active
                      ? 'border-accent-primary bg-elevated text-accent-primary font-semibold'
                      : 'border-subtle bg-elevated text-ink-secondary'
                  }`}
                >
                  {mult}x
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Recalculated Totals */}
        <div className="grid grid-cols-4 gap-2 rounded-md border border-subtle bg-elevated p-3 text-center">
          <div>
            <p className="text-[10px] text-ink-muted">Calories</p>
            <p className="font-display text-xl font-semibold tabular-nums text-accent-primary">
              {liveTotals.calories}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-ink-muted">Protein</p>
            <p className="font-display text-xl font-semibold tabular-nums text-accent-success">
              {liveTotals.protein}g
            </p>
          </div>
          <div>
            <p className="text-[10px] text-ink-muted">Carbs</p>
            <p className="font-display text-xl font-semibold tabular-nums text-accent-voice">
              {liveTotals.carbs}g
            </p>
          </div>
          <div>
            <p className="text-[10px] text-ink-muted">Fat</p>
            <p className="font-display text-xl font-semibold tabular-nums text-accent-warning">
              {liveTotals.fat}g
            </p>
          </div>
        </div>

        {warnings.length > 0 && (
          <div className="rounded-md border border-accent-warning/40 bg-accent-warning/10 p-3 space-y-1 text-xs text-ink-primary">
            <div className="flex items-center gap-1.5 font-semibold text-accent-warning">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clinical meal notice</span>
            </div>
            {warnings.map((w, i) => (
              <p key={i}>• {w}</p>
            ))}
          </div>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={() =>
            onConfirm({
              oil_level: oilLevel,
              oil_tsp: oilTsp,
              portion_multiplier: portion,
              items: analysis.items,
            })
          }
          className="btn-press w-full min-h-[50px] rounded-md bg-accent-primary text-accent-onPrimary font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <Check className="w-4 h-4" aria-hidden="true" />
          <span>{submitting ? 'Saving meal…' : 'Confirm & Log Meal'}</span>
        </button>
      </div>
    </div>
  );
}
