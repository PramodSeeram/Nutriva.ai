'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  FilePlus2,
  Loader2,
  Save,
  Scale,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ScanComparisonTable } from '@/components/ScanComparisonTable';
import { BottomNav } from '@/components/BottomNav';
import { UnitTogglePill } from '@/components/UnitTogglePill';
import {
  getProfile,
  getScanHistory,
  parseAccuniqScan,
  saveAccuniqScan,
} from '@/lib/api';
import { compressImageToDataUrl } from '@/lib/imageCompress';
import { convertWeight } from '@/lib/units';
import type { AccuniqScan, WeightUnit } from '@/types/nutriva';

interface ScanFormState {
  scan_date: string;
  machine_model: string;
  scanned_height_cm: string;
  weight_kg: string;
  smm_kg: string;
  body_fat_mass_kg: string;
  pbf_percent: string;
  fat_free_mass_kg: string;
  total_body_water_l: string;
  ecw_ratio: string;
  visceral_fat_level: string;
  visceral_fat_area_cm2: string;
  abdominal_circ_cm: string;
  whr: string;
  total_score: string;
  bio_age: string;
  segmental_data: AccuniqScan['segmental_data'];
}

function emptyFormState(): ScanFormState {
  return {
    scan_date: new Date().toISOString().slice(0, 10),
    machine_model: 'ACCUNIQ BC380',
    scanned_height_cm: '',
    weight_kg: '',
    smm_kg: '',
    body_fat_mass_kg: '',
    pbf_percent: '',
    fat_free_mass_kg: '',
    total_body_water_l: '',
    ecw_ratio: '',
    visceral_fat_level: '',
    visceral_fat_area_cm2: '',
    abdominal_circ_cm: '',
    whr: '',
    total_score: '',
    bio_age: '',
    segmental_data: {},
  };
}

function scanToFormState(scan: AccuniqScan): ScanFormState {
  const numStr = (v?: number | null) =>
    typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  return {
    scan_date: (scan.scan_date || new Date().toISOString()).slice(0, 10),
    machine_model: scan.machine_model || 'ACCUNIQ BC380',
    scanned_height_cm: numStr(scan.scanned_height_cm),
    weight_kg: numStr(scan.weight_kg),
    smm_kg: numStr(scan.smm_kg),
    body_fat_mass_kg: numStr(scan.body_fat_mass_kg),
    pbf_percent: numStr(scan.pbf_percent),
    fat_free_mass_kg: numStr(scan.fat_free_mass_kg),
    total_body_water_l: numStr(scan.total_body_water_l),
    ecw_ratio: numStr(scan.ecw_ratio),
    visceral_fat_level: numStr(scan.visceral_fat_level),
    visceral_fat_area_cm2: numStr(scan.visceral_fat_area_cm2),
    abdominal_circ_cm: numStr(scan.abdominal_circ_cm),
    whr: numStr(scan.whr),
    total_score: numStr(scan.total_score),
    bio_age: numStr(scan.bio_age),
    segmental_data: scan.segmental_data || {},
  };
}

export default function AccuniqScanPage() {
  const [scans, setScans] = useState<AccuniqScan[]>([]);
  const [verifiedHeightCm, setVerifiedHeightCm] = useState<number>(0); // filled from the profile on load
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [uiMode, setUiMode] = useState<'pro' | 'simple'>('pro');
  const [language, setLanguage] = useState<'en' | 'te' | 'tenglish'>('en');
  const [form, setForm] = useState<ScanFormState>(() => emptyFormState());
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showManualForm, setShowManualForm] = useState<boolean>(false);

  const [loading, setLoading] = useState(true);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [historyRes, profileRes] = await Promise.all([
        getScanHistory().catch(() => []),
        getProfile().catch(() => null),
      ]);
      const list = Array.isArray(historyRes)
        ? historyRes
        : (historyRes as unknown as { scans?: AccuniqScan[] })?.scans || [];
      setScans(list);
      if (profileRes?.verified_height_cm) {
        setVerifiedHeightCm(profileRes.verified_height_cm);
      }
      if (profileRes?.preferred_weight_unit) {
        setUnit(profileRes.preferred_weight_unit);
      }
      if (profileRes) {
        setUiMode(profileRes.ui_mode || 'pro');
        setLanguage(profileRes.preferred_language || 'en');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    setOcrBusy(true);
    try {
      const compressed = await compressImageToDataUrl(file, 1024, 0.86);
      setPreviewUrl(compressed.dataUrl);

      const parsed = await parseAccuniqScan({ image_base64: compressed.base64 });
      const unwrapped = (parsed as unknown as { scan?: AccuniqScan })?.scan || parsed;
      setForm(scanToFormState(unwrapped));
      setShowManualForm(true);
      setStatusMsg({
        kind: 'ok',
        text: 'ACCUNIQ BC380 metrics extracted. Verify values below and save.',
      });
    } catch (err) {
      setShowManualForm(true);
      setStatusMsg({
        kind: 'err',
        text:
          err instanceof Error
            ? `${err.message} You can still enter or edit the scan figures manually below.`
            : 'OCR unavailable; enter your BC380 printout figures below.',
      });
    } finally {
      setOcrBusy(false);
    }
  };

  const handleSaveScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const weight = Number(form.weight_kg);
    const smm = Number(form.smm_kg);
    const bfm = Number(form.body_fat_mass_kg);
    const pbf = Number(form.pbf_percent);
    if (!Number.isFinite(weight) || weight <= 0) {
      setStatusMsg({ kind: 'err', text: 'Enter a valid body weight in kg.' });
      return;
    }

    const optNum = (val: string) => {
      const n = Number(val);
      return val.trim() !== '' && Number.isFinite(n) ? n : null;
    };

    setSaving(true);
    setStatusMsg(null);
    try {
      const savedRes = await saveAccuniqScan({
        scan_date: form.scan_date,
        machine_model: form.machine_model || 'ACCUNIQ BC380',
        scanned_height_cm: optNum(form.scanned_height_cm),
        verified_height_cm: verifiedHeightCm,
        weight_kg: weight,
        smm_kg: Number.isFinite(smm) ? smm : 0,
        body_fat_mass_kg: Number.isFinite(bfm) ? bfm : 0,
        pbf_percent: Number.isFinite(pbf) ? pbf : 0,
        fat_free_mass_kg: optNum(form.fat_free_mass_kg),
        total_body_water_l: optNum(form.total_body_water_l),
        ecw_ratio: optNum(form.ecw_ratio),
        visceral_fat_level: optNum(form.visceral_fat_level),
        visceral_fat_area_cm2: optNum(form.visceral_fat_area_cm2),
        abdominal_circ_cm: optNum(form.abdominal_circ_cm),
        whr: optNum(form.whr),
        total_score: optNum(form.total_score),
        bio_age: optNum(form.bio_age),
        segmental_data: form.segmental_data,
      });
      const saved = (savedRes as unknown as { scan?: AccuniqScan })?.scan || savedRes;
      setScans((prev) => [saved, ...prev]);
      setShowManualForm(false);
      setPreviewUrl(null);
      setForm(emptyFormState());
      setStatusMsg({
        kind: 'ok',
        text: 'ACCUNIQ BC380 scan saved with verified height adjustments.',
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save ACCUNIQ scan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const trendData = useMemo(() => {
    return [...scans]
      .sort((a, b) => new Date(a.scan_date).getTime() - new Date(b.scan_date).getTime())
      .map((s) => ({
        dateLabel: new Intl.DateTimeFormat('en-IN', {
          day: 'numeric',
          month: 'short',
        }).format(new Date(s.scan_date)),
        weight: convertWeight(s.weight_kg, 'kg', unit, 1),
        smm: convertWeight(s.smm_kg, 'kg', unit, 1),
        fatMass: convertWeight(s.body_fat_mass_kg, 'kg', unit, 1),
        pbf: Number(s.pbf_percent?.toFixed(1) ?? 0),
      }));
  }, [scans, unit]);

  return (
    <main className="mx-auto max-w-3xl px-4 pt-5 safe-bottom-nav">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-subtle bg-surface text-ink-secondary"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
              ACCUNIQ BC380 Scanner
            </h1>
            <p className="font-mono text-xs text-ink-muted tabular-nums">
              {verifiedHeightCm > 0 ? `Verified height lock: ${verifiedHeightCm.toFixed(1)} cm` : 'Loading profile…'}
            </p>
          </div>
        </div>

        <UnitTogglePill unit={unit} onChange={setUnit} size="md" label="Scan weight unit" />
      </header>

      {/* Upload & Manual Entry Triggers */}
      <section className="mt-4 bento-card bento-squircle p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              Import BC380 Result Sheet
            </h2>
            <p className="text-xs text-ink-muted">
              Photo OCR replaces the scanner&apos;s height with your verified height before computing BMI and BMR.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-accent-primary px-4 text-xs font-semibold text-accent-onPrimary active:scale-[0.97]">
              {ocrBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{ocrBusy ? 'Extracting…' : 'Upload BC380 Photo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                disabled={ocrBusy}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3.5 text-xs font-medium text-ink-primary active:scale-[0.97]"
            >
              <FilePlus2 className="h-4 w-4 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
              {showManualForm ? 'Hide Form' : 'Manual Entry'}
            </button>
          </div>
        </div>

        {previewUrl ? (
          <div className="overflow-hidden rounded-xl border border-subtle bg-elevated/60 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="ACCUNIQ BC380 result sheet preview"
              width={480}
              height={320}
              className="mx-auto max-h-56 w-auto rounded-lg object-contain"
            />
          </div>
        ) : null}

        {statusMsg ? (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              statusMsg.kind === 'ok'
                ? 'border-accent-success/40 bg-accent-success/15 text-ink-primary'
                : 'border-accent-danger/40 bg-accent-danger/15 text-ink-primary'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMsg.text}</span>
          </div>
        ) : null}

        {/* Structured Editable Scan Form */}
        {showManualForm ? (
          <form onSubmit={handleSaveScan} className="pt-2 border-t border-subtle space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="text-xs text-ink-secondary">
                Scan date
                <input
                  type="date"
                  required
                  value={form.scan_date}
                  onChange={(e) => setForm((f) => ({ ...f, scan_date: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-sm text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Scanned height (cm)
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  placeholder="172.6…"
                  value={form.scanned_height_cm}
                  onChange={(e) => setForm((f) => ({ ...f, scanned_height_cm: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Weight (kg) *
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  required
                  placeholder="e.g. 72.4"
                  value={form.weight_kg}
                  onChange={(e) => setForm((f) => ({ ...f, weight_kg: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                SMM (kg) *
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  required
                  placeholder="33.2…"
                  value={form.smm_kg}
                  onChange={(e) => setForm((f) => ({ ...f, smm_kg: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Body Fat Mass (kg) *
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  required
                  placeholder="29.1…"
                  value={form.body_fat_mass_kg}
                  onChange={(e) => setForm((f) => ({ ...f, body_fat_mass_kg: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                PBF (%) *
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  required
                  placeholder="32.8…"
                  value={form.pbf_percent}
                  onChange={(e) => setForm((f) => ({ ...f, pbf_percent: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Total Body Water (L)
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={form.total_body_water_l}
                  onChange={(e) => setForm((f) => ({ ...f, total_body_water_l: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                ECW Ratio
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  value={form.ecw_ratio}
                  onChange={(e) => setForm((f) => ({ ...f, ecw_ratio: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Visceral Fat Level
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  value={form.visceral_fat_level}
                  onChange={(e) => setForm((f) => ({ ...f, visceral_fat_level: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Abdominal Circ. (cm)
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={form.abdominal_circ_cm}
                  onChange={(e) => setForm((f) => ({ ...f, abdominal_circ_cm: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Body Score (/100)
                <input
                  type="number"
                  inputMode="numeric"
                  value={form.total_score}
                  onChange={(e) => setForm((f) => ({ ...f, total_score: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
              <label className="text-xs text-ink-secondary">
                Bio Age (yrs)
                <input
                  type="number"
                  inputMode="numeric"
                  value={form.bio_age}
                  onChange={(e) => setForm((f) => ({ ...f, bio_age: e.target.value }))}
                  className="mt-1 h-11 w-full rounded-xl border border-subtle bg-elevated px-3 font-mono text-base tabular-nums text-ink-primary"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent-primary px-5 text-sm font-semibold text-accent-onPrimary disabled:opacity-60 active:scale-[0.97]"
              >
                <Save className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                {saving ? 'Saving Scan…' : 'Save ACCUNIQ Scan'}
              </button>
            </div>
          </form>
        ) : null}
      </section>

      {/* Multi-Scan Recharts Trend */}
      {trendData.length > 0 ? (
        <section className="mt-4 bento-card bento-squircle p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                Body Recomposition Trend
              </h2>
              <p className="text-xs text-ink-muted">
                Weight &amp; SMM ({unit}) vs Body Fat % across scans
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-ink-secondary">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-accent-primary" />
                SMM
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-accent-coral" />
                Fat Mass
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
                PBF %
              </span>
            </div>
          </div>

          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" vertical={false} />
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
                  width={44}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0e1114',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: 12,
                    color: '#f8fafc',
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="smm"
                  name={`SMM (${unit})`}
                  stroke="var(--accent-primary)"
                  strokeWidth={2.25}
                  dot={{ r: 4, fill: 'var(--accent-primary)' }}
                />
                <Line
                  type="monotone"
                  dataKey="fatMass"
                  name={`Fat Mass (${unit})`}
                  stroke="var(--accent-coral)"
                  strokeWidth={2.25}
                  dot={{ r: 4, fill: 'var(--accent-coral)' }}
                />
                <Line
                  type="monotone"
                  dataKey="pbf"
                  name="PBF (%)"
                  stroke="#38BDF8"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#38BDF8' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      ) : null}

      {/* Scan Comparison Table */}
      <div className="mt-4">
        {loading ? (
          <div className="bento-card p-6 text-center text-xs text-ink-muted">
            <Scale className="mx-auto h-6 w-6 text-ink-muted" aria-hidden="true" />
            <p className="mt-2">Loading scan history…</p>
          </div>
        ) : (
          <ScanComparisonTable
            scans={scans}
            verifiedHeightCm={verifiedHeightCm}
            unit={unit}
          />
        )}
      </div>
      <BottomNav mode={uiMode} language={language} />
    </main>
  );
}
