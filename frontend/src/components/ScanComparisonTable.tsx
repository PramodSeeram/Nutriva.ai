'use client';

import React from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Minus, Scale } from 'lucide-react';
import { convertWeight } from '@/lib/units';
import type { AccuniqScan, WeightUnit } from '@/types/nutriva';

export interface ScanComparisonTableProps {
  scans: AccuniqScan[];
  verifiedHeightCm?: number;
  unit?: WeightUnit;
}

interface MetricRowConfig {
  label: string;
  key: keyof AccuniqScan;
  unitLabel: string;
  decimals: number;
  lowerIsBetter?: boolean;
  higherIsBetter?: boolean;
  convertMass?: boolean;
}

const COMPARISON_METRICS: MetricRowConfig[] = [
  { label: 'Body Weight', key: 'weight_kg', unitLabel: 'kg', decimals: 1, lowerIsBetter: true, convertMass: true },
  { label: 'Skeletal Muscle Mass (SMM)', key: 'smm_kg', unitLabel: 'kg', decimals: 1, higherIsBetter: true, convertMass: true },
  { label: 'Body Fat Mass', key: 'body_fat_mass_kg', unitLabel: 'kg', decimals: 1, lowerIsBetter: true, convertMass: true },
  { label: 'Percent Body Fat (PBF)', key: 'pbf_percent', unitLabel: '%', decimals: 1, lowerIsBetter: true },
  { label: 'Fat-Free Mass', key: 'fat_free_mass_kg', unitLabel: 'kg', decimals: 1, higherIsBetter: true, convertMass: true },
  { label: 'Total Body Water (TBW)', key: 'total_body_water_l', unitLabel: 'L', decimals: 1 },
  { label: 'ECW Ratio', key: 'ecw_ratio', unitLabel: '', decimals: 3 },
  { label: 'Visceral Fat Level', key: 'visceral_fat_level', unitLabel: 'lvl', decimals: 1, lowerIsBetter: true },
  { label: 'Visceral Fat Area', key: 'visceral_fat_area_cm2', unitLabel: 'cm²', decimals: 1, lowerIsBetter: true },
  { label: 'Abdominal Circumference', key: 'abdominal_circ_cm', unitLabel: 'cm', decimals: 1, lowerIsBetter: true },
  { label: 'Waist-Hip Ratio (WHR)', key: 'whr', unitLabel: '', decimals: 2, lowerIsBetter: true },
  { label: 'Adjusted BMI (Verified Height)', key: 'adjusted_bmi', unitLabel: 'kg/m²', decimals: 1, lowerIsBetter: true },
  { label: 'Adjusted BMR (Mifflin)', key: 'adjusted_bmr', unitLabel: 'kcal', decimals: 0 },
  { label: 'Body Score', key: 'total_score', unitLabel: '/100', decimals: 0, higherIsBetter: true },
  { label: 'Biological Age', key: 'bio_age', unitLabel: 'yrs', decimals: 0, lowerIsBetter: true },
];

const SEGMENT_LABELS: Record<string, string> = {
  right_arm: 'Right Arm',
  left_arm: 'Left Arm',
  trunk: 'Trunk',
  right_leg: 'Right Leg',
  left_leg: 'Left Leg',
};

function formatDate(dateStr: string): string {
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function ScanComparisonTable({
  scans,
  verifiedHeightCm = 177.8,
  unit = 'kg',
}: ScanComparisonTableProps) {
  if (!scans || scans.length === 0) {
    return (
      <div className="bento-card bento-squircle p-6 text-center">
        <Scale className="mx-auto h-7 w-7 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
        <p className="mt-2 text-sm font-medium text-ink-secondary">
          No ACCUNIQ BC380 scans recorded yet
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          Upload a BC380 printout photo or enter a scan above to track muscle, fat, and visceral deltas.
        </p>
      </div>
    );
  }

  const ordered = [...scans].sort(
    (a, b) => new Date(b.scan_date).getTime() - new Date(a.scan_date).getTime()
  );
  const latest = ordered[0];
  const previous = ordered[1] || null;

  const effectiveVerifiedHeight = latest.verified_height_cm || verifiedHeightCm;
  const scannedHeight = latest.scanned_height_cm;
  const hasHeightDiscrepancy = Boolean(
    latest.height_discrepancy_detected ||
      (typeof scannedHeight === 'number' &&
        Math.abs(scannedHeight - effectiveVerifiedHeight) > 1.5)
  );

  const readNumeric = (scan: AccuniqScan | null, cfg: MetricRowConfig): number | null => {
    if (!scan) return null;
    const raw = scan[cfg.key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
    if (cfg.convertMass && unit === 'lbs') {
      return convertWeight(raw, 'kg', 'lbs', cfg.decimals);
    }
    return raw;
  };

  const displayUnit = (cfg: MetricRowConfig): string => {
    if (cfg.convertMass) return unit;
    return cfg.unitLabel;
  };

  const formatVal = (val: number | null, cfg: MetricRowConfig): string => {
    if (val === null) return '—';
    const num = val.toFixed(cfg.decimals);
    const u = displayUnit(cfg);
    return u ? `${num} ${u}` : num;
  };

  const summaryCards: MetricRowConfig[] = COMPARISON_METRICS.slice(0, 4);
  const segmentEntries = Object.entries(latest.segmental_data || {});

  return (
    <div className="space-y-4">
      {/* Height Discrepancy Callout */}
      {hasHeightDiscrepancy ? (
        <div
          role="note"
          className="bento-card flex items-start gap-3 border-accent-warning/40 bg-accent-warning/10 p-4"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-accent-warning"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="min-w-0 text-xs leading-relaxed">
            <p className="font-semibold text-accent-warning">
              ACCUNIQ Height Discrepancy Overridden
            </p>
            <p className="mt-0.5 text-ink-secondary tabular-nums">
              Scanner read{' '}
              <span className="font-mono font-semibold text-ink-primary">
                {typeof scannedHeight === 'number' ? `${scannedHeight.toFixed(1)} cm` : 'mismatch'}
              </span>
              , overridden with your verified height{' '}
              <span className="font-mono font-semibold text-ink-primary">
                {effectiveVerifiedHeight.toFixed(1)} cm
              </span>{' '}
              for true BMI ({latest.adjusted_bmi?.toFixed(1) ?? '—'}) and Mifflin-St Jeor BMR (
              {latest.adjusted_bmr ? `${Math.round(latest.adjusted_bmr)} kcal` : '—'}).
            </p>
          </div>
        </div>
      ) : null}

      {/* Top 4 Bento Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {summaryCards.map((cfg) => {
          const curr = readNumeric(latest, cfg);
          const prev = readNumeric(previous, cfg);
          const delta = curr !== null && prev !== null ? curr - prev : null;
          const isGood =
            delta !== null &&
            delta !== 0 &&
            ((cfg.higherIsBetter && delta > 0) || (cfg.lowerIsBetter && delta < 0));
          const isBad =
            delta !== null &&
            delta !== 0 &&
            ((cfg.higherIsBetter && delta < 0) || (cfg.lowerIsBetter && delta > 0));

          return (
            <div key={String(cfg.key)} className="bento-card p-3.5">
              <p className="text-[11px] font-medium text-ink-muted truncate">{cfg.label}</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink-primary">
                {curr !== null ? curr.toFixed(cfg.decimals) : '—'}
                <span className="ml-1 font-mono text-xs font-normal text-ink-muted">
                  {displayUnit(cfg)}
                </span>
              </p>
              {delta !== null ? (
                <div
                  className={`mt-1 inline-flex items-center gap-1 font-mono text-[11px] tabular-nums ${
                    isGood
                      ? 'text-accent-success'
                      : isBad
                        ? 'text-accent-coral'
                        : 'text-ink-muted'
                  }`}
                >
                  {delta > 0 ? (
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : delta < 0 ? (
                    <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {delta > 0 ? `+${delta.toFixed(cfg.decimals)}` : delta.toFixed(cfg.decimals)}{' '}
                    {displayUnit(cfg)}
                  </span>
                </div>
              ) : (
                <p className="mt-1 font-mono text-[11px] text-ink-muted">Baseline scan</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Full Delta Comparison Table */}
      <div className="bento-card bento-squircle overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">
              ACCUNIQ BC380 Body Composition Comparison
            </h3>
            <p className="font-mono text-[11px] text-ink-muted">
              Latest: {formatDate(latest.scan_date)}
              {previous ? ` vs Previous: ${formatDate(previous.scan_date)}` : ''}
            </p>
          </div>
          <span className="rounded-full border border-subtle bg-elevated px-2.5 py-0.5 font-mono text-[11px] text-ink-secondary">
            {latest.machine_model || 'ACCUNIQ BC380'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-subtle bg-elevated/50 text-ink-muted">
                <th className="px-4 py-2.5 font-medium">Metric</th>
                <th className="px-3 py-2.5 text-right font-medium">Latest</th>
                {previous ? (
                  <>
                    <th className="px-3 py-2.5 text-right font-medium">Previous</th>
                    <th className="px-4 py-2.5 text-right font-medium">Delta</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {COMPARISON_METRICS.map((cfg) => {
                const curr = readNumeric(latest, cfg);
                const prev = readNumeric(previous, cfg);
                const delta = curr !== null && prev !== null ? curr - prev : null;
                if (curr === null && prev === null) return null;

                const isGood =
                  delta !== null &&
                  delta !== 0 &&
                  ((cfg.higherIsBetter && delta > 0) || (cfg.lowerIsBetter && delta < 0));
                const isBad =
                  delta !== null &&
                  delta !== 0 &&
                  ((cfg.higherIsBetter && delta < 0) || (cfg.lowerIsBetter && delta > 0));

                return (
                  <tr key={String(cfg.key)} className="hover:bg-elevated/30">
                    <td className="px-4 py-2.5 font-medium text-ink-secondary">{cfg.label}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink-primary">
                      {formatVal(curr, cfg)}
                    </td>
                    {previous ? (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink-muted">
                          {formatVal(prev, cfg)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                            isGood
                              ? 'text-accent-success'
                              : isBad
                                ? 'text-accent-coral'
                                : 'text-ink-muted'
                          }`}
                        >
                          {delta === null
                            ? '—'
                            : `${delta > 0 ? '+' : ''}${delta.toFixed(cfg.decimals)}${
                                displayUnit(cfg) ? ` ${displayUnit(cfg)}` : ''
                              }`}
                        </td>
                      </>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Segmental Lean / Fat Breakdown */}
      {segmentEntries.length > 0 ? (
        <div className="bento-card p-4">
          <h4 className="text-sm font-semibold text-ink-primary">Segmental Analysis</h4>
          <p className="text-xs text-ink-muted">Regional lean mass and balance from latest scan</p>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {segmentEntries.map(([segKey, seg]) => {
              const massDisplay =
                typeof seg?.mass_kg === 'number'
                  ? unit === 'lbs'
                    ? `${convertWeight(seg.mass_kg, 'kg', 'lbs', 1)} lbs`
                    : `${seg.mass_kg.toFixed(1)} kg`
                  : '—';
              return (
                <div
                  key={segKey}
                  className="rounded-xl border border-subtle bg-elevated/70 p-2.5"
                >
                  <p className="text-[11px] font-medium text-ink-muted">
                    {SEGMENT_LABELS[segKey] || segKey.replace(/_/g, ' ')}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-ink-primary">
                    {massDisplay}
                  </p>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-ink-secondary tabular-nums">
                    <span>
                      {typeof seg?.percent === 'number' ? `${seg.percent.toFixed(0)}%` : '—'}
                    </span>
                    {seg?.rating ? (
                      <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] text-ink-muted">
                        {seg.rating}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
