import type { WeightUnit } from '@/types/nutriva';

export const KG_PER_LB = 0.45359237;

/**
 * Convert a weight value cleanly between kg and lbs without drift.
 */
export function convertWeight(
  value: number,
  from: WeightUnit,
  to: WeightUnit,
  decimals = 1
): number {
  if (!Number.isFinite(value)) return 0;
  if (from === to) return roundTo(value, decimals);
  const converted = from === 'lbs' ? value * KG_PER_LB : value / KG_PER_LB;
  return roundTo(converted, decimals);
}

/**
 * Format a weight value with unit label for display.
 */
export function formatWeight(
  value: number,
  unit: WeightUnit,
  decimals = 1
): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${roundTo(safe, decimals).toFixed(decimals === 0 ? 0 : 1)} ${unit}`;
}

/**
 * Return standard quick-plate increments for the active unit.
 */
export function getQuickPlateChips(unit: WeightUnit): number[] {
  return unit === 'lbs' ? [5, 10, 25, 35, 45] : [2.5, 5, 10, 15, 20];
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}
