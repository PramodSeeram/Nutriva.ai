'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellRing,
  Check,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  Moon,
  Plus,
  Scale,
  Settings,
  Sparkles,
  Utensils,
  Zap,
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
import { UnitTogglePill } from '@/components/UnitTogglePill';
import { CalorieTrackerCard } from '@/components/ui/tracker-card';
import { WeeklyScheduleCard } from '@/components/WeeklyScheduleCard';
import { RecommendedSessionCard } from '@/components/RecommendedSessionCard';
import { localIsoDate } from '@/lib/workoutPlan';
import { convertWeight } from '@/lib/units';
import type {
  CoachNudge,
  DailyMetric,
  DailyMetricsSummary,
  FitbitStatus,
  FoodItem,
  GymMachine,
  MealLog,
  Profile,
  RecoveryBannerResponse,
  WeightUnit,
  WorkoutLog,
  WorkoutPlan,
} from '@/types/nutriva';

interface ProDashboardProps {
  profile: Profile;
  dailySummary: DailyMetricsSummary;
  todayMeals: MealLog[];
  mealTotals: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  activePlan: WorkoutPlan | null;
  recentWorkouts: WorkoutLog[];
  nudges: CoachNudge[];
  fitbitStatus: FitbitStatus | null;
  recoveryBanner: RecoveryBannerResponse | null;
  availableFoods?: FoodItem[];
  machines?: GymMachine[];
  onRecordMeal?: () => void;
  unit: WeightUnit;
  onChangeUnit: (next: WeightUnit) => void;
  onLogWeight: (weightKg: number) => Promise<void>;
  onAddWater: (deltaLiters: number) => Promise<void>;
  onToggleCreatine: (taken: boolean) => Promise<void>;
  onLogSteps: (steps: number) => Promise<void>;
  onLogSleepHr: (sleepHours?: number, restingHr?: number) => Promise<void>;
}

const MATRIX_SLOTS = ['Steps', 'Water', 'Weigh-in', 'Train', 'Meals'];
const MATRIX_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function ProDashboard({
  profile,
  dailySummary,
  todayMeals,
  mealTotals,
  activePlan,
  recentWorkouts,
  nudges,
  fitbitStatus,
  recoveryBanner,
  availableFoods = [],
  machines = [],
  onRecordMeal,
  unit,
  onChangeUnit,
  onLogWeight,
  onAddWater,
  onToggleCreatine,
  onLogSteps,
  onLogSleepHr,
}: ProDashboardProps) {
  const today = dailySummary.today;
  const [weightInput, setWeightInput] = useState<string>(() => {
    const base = today.morning_weight_kg ?? profile.current_weight_kg;
    return base ? String(convertWeight(base, 'kg', unit, 1)) : '';
  });
  const [stepsInput, setStepsInput] = useState<string>('');
  const [showStepEditor, setShowStepEditor] = useState(false);
  const [showSleepEditor, setShowSleepEditor] = useState(false);
  const [sleepInput, setSleepInput] = useState<string>(
    today.sleep_hours != null ? String(today.sleep_hours) : ''
  );
  const [hrInput, setHrInput] = useState<string>(
    today.resting_hr != null ? String(today.resting_hr) : ''
  );
  const [savingAction, setSavingAction] = useState<string | null>(null);
  const [showNudges, setShowNudges] = useState(() => nudges.some((n) => n.priority === 'warning'));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (profile.full_name || '').trim().split(/\s+/)[0];

  const trainedDates = useMemo(
    () => new Set(recentWorkouts.map((w) => localIsoDate(new Date(w.logged_at)))),
    [recentWorkouts]
  );

  const daysToGoal = useMemo(() => {
    if (!profile.goal_date) return null;
    const diff = Math.ceil(
      (new Date(profile.goal_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );
    return Number.isFinite(diff) ? Math.max(0, diff) : null;
  }, [profile.goal_date]);

  const streakDays = useMemo(() => {
    if (dailySummary.streak_days !== undefined) return dailySummary.streak_days;
    return dailySummary.history.filter(
      (d) => d.morning_weight_kg != null || d.steps > 0 || d.water_liters > 0
    ).length;
  }, [dailySummary]);

  const calorieTarget = Math.max(1, profile.daily_calorie_target || 2000);
  const caloriePct = Math.min(100, Math.round((mealTotals.calories / calorieTarget) * 100));
  const caloriesRemaining = Math.max(0, calorieTarget - Math.round(mealTotals.calories));

  const calorieSuggestions = useMemo(() => {
    const maxCalories = Math.max(250, caloriesRemaining);
    return availableFoods
      .filter((item) => {
        if (item.category === 'fat' || item.category === 'condiment') return false;
        if (item.calories <= 45 || item.calories > maxCalories) return false;
        const idLower = item.id.toLowerCase();
        const isMeatOrFish = ['chicken', 'fish', 'mutton', 'prawn', 'meat'].some((k) =>
          idLower.includes(k)
        );
        const isEgg = idLower.includes('egg');
        if (profile.diet_type === 'veg' && (isMeatOrFish || isEgg)) return false;
        if (profile.diet_type === 'eggetarian' && isMeatOrFish) return false;
        if (profile.medical_flags?.high_bp && item.high_sodium) return false;
        if (profile.medical_flags?.diabetes && item.high_sugar) return false;
        return true;
      })
      .sort(
        (a, b) =>
          b.protein_g / Math.max(b.calories, 1) -
          a.protein_g / Math.max(a.calories, 1)
      )
      .slice(0, 3)
      .map((item) => ({
        name: `${item.name_en} (${item.serving_label})`,
        calories: Math.round(item.calories),
      }));
  }, [
    availableFoods,
    caloriesRemaining,
    profile.diet_type,
    profile.medical_flags?.diabetes,
    profile.medical_flags?.high_bp,
  ]);

  const stepsTarget = Math.max(1, profile.daily_steps_target || 9000);
  const stepsPct = Math.min(100, Math.round(((today.steps || 0) / stepsTarget) * 100));
  const filledRulerTicks = Math.round((stepsPct / 100) * 32);

  const stepStreak = useMemo(() => {
    const byDate = new Map(dailySummary.history.map((m) => [m.metric_date, m.steps || 0]));
    byDate.set(today.metric_date, today.steps || 0);
    const d = new Date();
    if ((byDate.get(localIsoDate(d)) ?? 0) < stepsTarget) d.setDate(d.getDate() - 1);
    let count = 0;
    while ((byDate.get(localIsoDate(d)) ?? 0) >= stepsTarget) {
      count += 1;
      d.setDate(d.getDate() - 1);
    }
    return count;
  }, [dailySummary.history, today, stepsTarget]);

  // Build real 7-day matrix from live history + today's meals/workouts (zero fake dots)
  const weeklyMatrix = useMemo(() => {
    const byDate = new Map<string, DailyMetric>();
    for (const item of dailySummary.history) {
      byDate.set(item.metric_date, item);
    }
    const now = new Date();
    const dayOfWeek = (now.getDay() + 6) % 7; // Mon=0..Sun=6
    const monday = new Date(now);
    monday.setDate(now.getDate() - dayOfWeek);

    return MATRIX_LABELS.map((label, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const iso = localIsoDate(d);
      const metric = byDate.get(iso);
      const isToday = iso === today.metric_date;

      const slots = [
        Boolean(metric && metric.steps >= stepsTarget * 0.7),
        Boolean(metric && metric.water_liters >= 2.0),
        Boolean(metric && metric.morning_weight_kg != null),
        trainedDates.has(iso),
        Boolean(isToday ? todayMeals.length > 0 : false),
      ];
      return { label, iso, slots };
    });
  }, [dailySummary.history, trainedDates, stepsTarget, today.metric_date, todayMeals.length]);

  // Resting HR for the last 7 calendar days (null where nothing was logged).
  const restingHrWeek = useMemo(() => {
    const byDate = new Map(dailySummary.history.map((m) => [m.metric_date, m]));
    byDate.set(today.metric_date, today);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const iso = localIsoDate(d);
      const hr = byDate.get(iso)?.resting_hr;
      return { date: iso, bpm: hr != null ? Number(hr) : null };
    });
  }, [dailySummary.history, today]);
  const hrValues = restingHrWeek.flatMap((d) => (d.bpm != null ? [d.bpm] : []));
  const hrAvg = hrValues.length ? Math.round(hrValues.reduce((a, b) => a + b, 0) / hrValues.length) : null;
  const hrMax = hrValues.length ? Math.max(...hrValues) : 0;
  const hrMin = hrValues.length ? Math.min(...hrValues) : 0;
  const trainedThisWeek = weeklyMatrix.filter((d) => d.slots[3]).length;

  // Weight chart data (live history converted to active unit)
  const weightChartData = useMemo(() => {
    return [...dailySummary.history]
      .filter((m) => m.morning_weight_kg != null)
      .sort((a, b) => a.metric_date.localeCompare(b.metric_date))
      .slice(-14)
      .map((m) => ({
        date: m.metric_date.slice(5),
        weight: convertWeight(Number(m.morning_weight_kg), 'kg', unit, 1),
        avg:
          m.rolling_7d_avg_kg != null
            ? convertWeight(Number(m.rolling_7d_avg_kg), 'kg', unit, 1)
            : null,
      }));
  }, [dailySummary.history, unit]);

  async function submitWeight(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(weightInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSavingAction('weight');
    try {
      const kg = convertWeight(parsed, unit, 'kg', 2);
      await onLogWeight(kg);
    } finally {
      setSavingAction(null);
    }
  }

  async function submitSteps(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(stepsInput);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setSavingAction('steps');
    try {
      await onLogSteps(Math.round(parsed));
      setShowStepEditor(false);
      setStepsInput('');
    } finally {
      setSavingAction(null);
    }
  }

  async function submitSleepHr(e: React.FormEvent) {
    e.preventDefault();
    setSavingAction('sleep');
    try {
      const s = sleepInput.trim() ? Number(sleepInput) : undefined;
      const hr = hrInput.trim() ? Math.round(Number(hrInput)) : undefined;
      await onLogSleepHr(s, hr);
      setShowSleepEditor(false);
    } finally {
      setSavingAction(null);
    }
  }

  // Arc math for Calorie gauge
  const arcRadius = 46;
  const arcCircumference = Math.PI * arcRadius;
  const arcOffset = arcCircumference * (1 - caloriePct / 100);

  return (
    <div className="mx-auto max-w-md md:max-w-3xl lg:max-w-5xl px-4 pt-4 safe-bottom-nav space-y-3.5">
      {/* VoltFit header: coach shortcut, notifications, settings */}
      <header className="flex items-center justify-between pt-2">
        <Link
          href="/coach"
          aria-label="Open AI coach"
          className="btn-press flex h-14 w-14 items-center justify-center rounded-full bg-accent-primary text-accent-onPrimary"
        >
          <Zap className="h-6 w-6" strokeWidth={2} fill="currentColor" aria-hidden="true" />
        </Link>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowNudges((v) => !v)}
            aria-expanded={showNudges}
            aria-label={`Notifications${nudges.length ? ` (${nudges.length})` : ''}`}
            className="btn-press relative flex h-14 w-14 items-center justify-center rounded-full border border-subtle bg-surface text-ink-primary"
          >
            <Bell className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            {nudges.length > 0 ? (
              <span className="absolute right-3.5 top-3 h-2.5 w-2.5 rounded-full bg-accent-primary" aria-hidden="true" />
            ) : null}
          </button>
          <Link
            href="/settings"
            aria-label="Settings"
            className="btn-press flex h-14 w-14 items-center justify-center rounded-full border border-subtle bg-surface text-ink-primary"
          >
            <Settings className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div className="flex items-center justify-between gap-3 pt-3">
        <h1 className="min-w-0 text-[28px] font-normal leading-tight tracking-tight text-ink-primary">
          {greeting}
          {firstName ? `, ${firstName}` : ''}
        </h1>
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-subtle bg-surface px-3.5 py-2 font-mono text-base tabular-nums text-ink-primary"
          aria-label={`${streakDays} day streak`}
        >
          <Flame className="h-4 w-4 text-accent-primary" fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
          {streakDays}d
        </span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-mono text-ink-muted tabular-nums">
          {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
          {daysToGoal !== null ? <span className="text-accent-primary"> · {daysToGoal}d to goal</span> : null}
        </p>
        <UnitTogglePill
          unit={unit}
          onChange={(next) => {
            onChangeUnit(next);
            const base = today.morning_weight_kg ?? profile.current_weight_kg;
            if (base) {
              setWeightInput(String(convertWeight(base, 'kg', next, 1)));
            }
          }}
        />
      </div>

      {/* Sleep Recovery Override Banner */}
      {recoveryBanner?.sleep_override_active && (
        <div className="bento-card volt-rim-crimson p-3.5 flex items-start gap-2.5 border-accent-coral/40">
          <Moon className="w-4 h-4 text-accent-coral shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-ink-secondary">
            <p className="font-semibold text-ink-primary">
              Recovery Override Active ({recoveryBanner.sleep_hours ?? '< 5.5'}h sleep)
            </p>
            <p className="mt-0.5 text-ink-muted">
              {recoveryBanner.message ||
                `Working load targets reduced by ${recoveryBanner.reduction_percent}% today to protect CNS recovery.`}
            </p>
          </div>
        </div>
      )}

      {/* Proactive Coach Nudges */}
      {showNudges && (
        <section aria-label="Coach nudges" className="space-y-2">
          {nudges.length === 0 ? (
            <p className="bento-card p-3.5 text-xs text-ink-muted">You&apos;re on track — no nudges right now.</p>
          ) : null}
          {nudges.map((nudge, idx) => (
            <div
              key={nudge.id || idx}
              className="bento-card p-3.5 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <BellRing
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    nudge.priority === 'warning'
                      ? 'text-accent-warning'
                      : 'text-accent-primary'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <p className="text-xs font-semibold text-ink-primary">{nudge.title}</p>
                  <p className="text-xs text-ink-secondary mt-0.5">{nudge.message}</p>
                </div>
              </div>
              {nudge.action_href && (
                <Link
                  href={nudge.action_href}
                  className="shrink-0 rounded-full bg-elevated p-2 text-ink-primary hover:bg-white/10"
                  aria-label={`Open ${nudge.title}`}
                >
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          ))}
        </section>
      )}

      <WeeklyScheduleCard plan={activePlan} trainedDates={trainedDates} goalDate={profile.goal_date} />

      <RecommendedSessionCard
        plan={activePlan}
        machines={machines}
        trainedToday={trainedDates.has(localIsoDate())}
        stepsTarget={stepsTarget}
      />

      {/* Bento Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {/* 1. Pure White Contrast Card: Total Steps + 32-tick Linear Ruler */}
        <article className="bento-squircle bg-bento-whiteBg text-bento-whiteInk p-4 flex flex-col justify-between min-h-[168px]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-[#7A7A7A]">Total steps</p>
              <p className="font-dot text-3xl leading-none mt-1 tabular-nums">
                {(today.steps || 0).toLocaleString('en-IN')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowStepEditor((v) => !v)}
              aria-label="Edit today steps"
              className="btn-press flex h-8 w-8 items-center justify-center rounded-full bg-black/5 text-bento-whiteInk"
            >
              <Footprints className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {showStepEditor ? (
            <form onSubmit={submitSteps} className="mt-2 flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                value={stepsInput}
                onChange={(e) => setStepsInput(e.target.value)}
                placeholder={String(today.steps || 0)}
                className="w-full min-h-[36px] rounded-md border border-black/15 bg-black/5 px-2 font-mono text-xs text-bento-whiteInk tabular-nums"
              />
              <button
                type="submit"
                disabled={savingAction === 'steps'}
                className="btn-press min-h-[36px] rounded-md bg-[#090909] px-2.5 text-xs font-medium text-white"
              >
                Save
              </button>
            </form>
          ) : (
            <div className="space-y-2 mt-3">
              {/* Linear Tick Ruler Bar */}
              <div className="flex items-end justify-between gap-[2px] h-5" aria-hidden="true">
                {Array.from({ length: 32 }).map((_, i) => (
                  <span
                    key={i}
                    className={`w-[2px] rounded-full ${
                      i < filledRulerTicks ? 'h-5 bg-[#090909]' : 'h-3 bg-black/20'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-[#6B6B6B] tabular-nums">
                <span>{stepsPct}%</span>
                <span>
                  {fitbitStatus?.connected ? 'Fitbit' : `Goal ${stepsTarget.toLocaleString('en-IN')}`}
                </span>
              </div>
            </div>
          )}

          <div className="mt-3">
            <p className="text-[11px] font-medium text-[#7A7A7A]">Streak</p>
            <p className="font-dot text-2xl leading-none mt-1 tabular-nums">
              {stepStreak} {stepStreak === 1 ? 'day' : 'days'}
            </p>
          </div>
        </article>

        {/* 2. Pastel Pink Weekly Activity Dot-Matrix Card */}
        <article className="bento-squircle bg-bento-pinkBg text-bento-whiteInk p-4 flex flex-col justify-between min-h-[168px]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-bento-whiteInk/70">Weekly matrix</p>
              <p className="font-display text-lg font-semibold leading-tight">
                {streakDays}d active
              </p>
            </div>
            <Sparkles className="w-4 h-4 text-bento-whiteInk" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div className="space-y-1.5 mt-2">
            {weeklyMatrix.map((row) => (
              <div key={row.iso} className="flex items-center justify-between gap-2">
                <span className="w-3 font-mono text-[10px] font-medium text-bento-whiteInk/75">
                  {row.label}
                </span>
                <div className="flex items-center gap-1.5">
                  {row.slots.map((filled, idx) => (
                    <span
                      key={idx}
                      title={`${MATRIX_SLOTS[idx]}: ${filled ? 'done' : 'not yet'}`}
                      className={`h-2.5 w-2.5 rounded-full ${
                        filled ? 'bg-[#090909]' : 'bg-white/85'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-right font-mono text-[9px] leading-tight text-bento-whiteInk/60">
            {MATRIX_SLOTS.join(' · ')}
          </p>
        </article>

        {/* 3. Calorie Arc + Macro Bento Card (Full 2-col span) */}
        <article className="col-span-2 bento-card volt-rim-amber p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Utensils className="w-4 h-4 text-accent-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink-primary">
                Nutrition today
              </h2>
            </div>
            <Link
              href="/log/meal"
              className="btn-press inline-flex items-center gap-1.5 rounded-full bg-accent-primary px-3 py-1.5 text-xs font-semibold text-accent-onPrimary"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Log meal</span>
            </Link>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative w-28 h-16 shrink-0 flex items-end justify-center">
              <svg viewBox="0 0 110 64" className="w-full h-full overflow-visible" aria-hidden="true">
                <path
                  d="M 9 56 A 46 46 0 0 1 101 56"
                  fill="none"
                  stroke="rgba(255,255,255,0.10)"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <path
                  d="M 9 56 A 46 46 0 0 1 101 56"
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={arcCircumference}
                  strokeDashoffset={arcOffset}
                />
              </svg>
              <div className="absolute bottom-0 text-center">
                <p className="font-dot text-2xl leading-none tabular-nums text-ink-primary">
                  {caloriesRemaining}
                </p>
                <p className="text-[10px] text-ink-muted">kcal left</p>
              </div>
            </div>

            <div className="flex-1 space-y-2">
              {[
                {
                  label: 'Protein',
                  val: Math.round(mealTotals.protein_g),
                  target: profile.daily_protein_target_g,
                  color: 'bg-accent-success',
                },
                {
                  label: 'Carbs',
                  val: Math.round(mealTotals.carbs_g),
                  target: profile.daily_carbs_target_g,
                  color: 'bg-accent-voice',
                },
                {
                  label: 'Fat',
                  val: Math.round(mealTotals.fat_g),
                  target: profile.daily_fat_target_g,
                  color: 'bg-accent-warning',
                },
              ].map((m) => {
                const pct = Math.min(100, Math.round((m.val / Math.max(1, m.target)) * 100));
                return (
                  <div key={m.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-secondary">{m.label}</span>
                      <span className="font-mono tabular-nums text-ink-primary">
                        {m.val} / {m.target}g
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-elevated overflow-hidden">
                      <div
                        className={`h-full rounded-full ${m.color}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-xs font-mono text-ink-muted tabular-nums">
            {Math.round(mealTotals.calories)} / {calorieTarget} kcal consumed · {todayMeals.length} meal{todayMeals.length === 1 ? '' : 's'} logged
          </p>
        </article>

        {/* 3b. Live Animated Calorie Tracker Card (shadcn/ui) */}
        <CalorieTrackerCard
          icon={<Utensils className="h-5 w-5" aria-hidden="true" />}
          title="Daily Calories"
          subtitle={`${todayMeals.length} meal${todayMeals.length === 1 ? '' : 's'} confirmed · ${caloriesRemaining} kcal left`}
          currentCalories={Math.round(mealTotals.calories)}
          goalCalories={calorieTarget}
          suggestions={calorieSuggestions}
          onRecord={onRecordMeal}
          className="col-span-2 max-w-none bento-squircle border-subtle volt-rim-amber shadow-none md:col-span-2"
        />

        {/* 4. Gym streak: trained days this week as lime dot clusters */}
        <article
          className="bento-card p-4 flex flex-col justify-between min-h-[168px]"
          aria-label={`Gym streak: trained ${trainedThisWeek} of 7 days this week`}
        >
          <div className="text-center">
            <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-elevated text-accent-pink">
              <Dumbbell className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <p className="mt-2 text-base text-ink-primary">Gym streak</p>
            <p className="font-mono text-xs tabular-nums text-ink-muted">{trainedThisWeek}/7</p>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 border-t border-subtle pt-2" aria-hidden="true">
            {weeklyMatrix.map((day) => (
              <div key={day.iso} className="flex flex-col items-center gap-1">
                <span className="font-mono text-[10px] text-ink-muted">{day.label}</span>
                <span className="grid grid-cols-2 gap-[2px]">
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={`h-1.5 w-1.5 rounded-full ${day.slots[3] ? 'bg-accent-primary' : 'bg-white/15'}`}
                    />
                  ))}
                </span>
              </div>
            ))}
          </div>
        </article>

        {/* 5. Hydration + Creatine Bento Widget */}
        <article className="bento-card p-4 flex flex-col justify-between min-h-[168px]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">Hydration</span>
            <Droplets className="w-4 h-4 text-accent-voice" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div>
            <p className="font-dot text-3xl tabular-nums text-ink-primary">
              {(today.water_liters || 0).toFixed(2)}
              <span className="text-sm font-mono text-ink-muted ml-1">L</span>
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onAddWater(0.25)}
                className="btn-press flex-1 min-h-[36px] rounded-md bg-elevated border border-subtle text-xs font-mono text-ink-primary"
              >
                +0.25L
              </button>
              <button
                type="button"
                onClick={() => onAddWater(0.5)}
                className="btn-press flex-1 min-h-[36px] rounded-md bg-accent-voice text-accent-onPrimary text-xs font-semibold font-mono"
              >
                +0.5L
              </button>
            </div>
          </div>

          {profile.medical_flags?.kidney_issue ? (
            <p className="text-[11px] text-accent-warning flex items-center gap-1 mt-1">
              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Creatine disabled (kidney rule)</span>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => onToggleCreatine(!today.creatine_taken)}
              className={`btn-press mt-2 min-h-[34px] rounded-md border px-2.5 text-xs font-medium flex items-center justify-between ${
                today.creatine_taken
                  ? 'border-accent-success/50 bg-accent-success/15 text-accent-success'
                  : 'border-subtle bg-elevated text-ink-secondary'
              }`}
            >
              <span>Creatine 5g</span>
              {today.creatine_taken && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          )}
        </article>

        {/* 6. Heart rate: 7-day resting HR with avg and range */}
        <article className="col-span-2 bento-card p-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-elevated text-accent-pink">
                <Heart className="h-5 w-5" fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base text-ink-primary">Heart rate</h2>
                <p className="text-xs text-ink-muted">Resting · last 7 days</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSleepEditor((v) => !v)}
              aria-label="Update sleep and heart rate"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-full bg-elevated text-ink-secondary"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {showSleepEditor ? (
            <form onSubmit={submitSleepHr} className="space-y-1.5 mt-2">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  placeholder="Sleep h"
                  value={sleepInput}
                  onChange={(e) => setSleepInput(e.target.value)}
                  className="min-h-[36px] rounded-md border border-subtle bg-elevated px-2 font-mono text-xs text-ink-primary tabular-nums"
                />
                <input
                  type="number"
                  placeholder="RHR bpm"
                  value={hrInput}
                  onChange={(e) => setHrInput(e.target.value)}
                  className="min-h-[36px] rounded-md border border-subtle bg-elevated px-2 font-mono text-xs text-ink-primary tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={savingAction === 'sleep'}
                className="btn-press w-full min-h-[34px] rounded-md bg-accent-coral text-accent-onPrimary text-xs font-semibold"
              >
                Save recovery
              </button>
            </form>
          ) : (
            <>
              <dl className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['Avg', hrAvg != null ? String(hrAvg) : null, 'bpm'],
                    ['Range', hrValues.length ? (hrMin === hrMax ? String(hrMin) : `${hrMin}-${hrMax}`) : null, 'bpm'],
                    ['Sleep', today.sleep_hours != null ? String(today.sleep_hours) : null, 'h'],
                  ] as const
                ).map(([label, value, suffix]) => (
                  <div key={label}>
                    <dt className="text-[11px] text-ink-muted">{label}</dt>
                    <dd className="font-dot text-2xl leading-tight tabular-nums text-ink-primary">
                      {value ?? '—'}
                      {value != null ? <span className="ml-1 font-dot text-xs text-ink-muted">{suffix}</span> : null}
                    </dd>
                  </div>
                ))}
              </dl>
              {hrValues.length > 0 ? (
                <div className="flex h-24 items-end gap-1.5" role="img" aria-label={`Resting heart rate logged on ${hrValues.length} of the last 7 days`}>
                  {restingHrWeek.map((d) => (
                    <span
                      key={d.date}
                      title={d.bpm != null ? `${d.date}: ${d.bpm} bpm` : `${d.date}: not logged`}
                      className={`flex-1 rounded-t-md ${d.bpm != null ? 'bg-accent-pink' : 'bg-white/10'}`}
                      style={{ height: d.bpm != null ? `${Math.max(18, (d.bpm / hrMax) * 100)}%` : '12%' }}
                    />
                  ))}
                </div>
              ) : (
                <p className="my-2 text-[11px] text-ink-muted">Tap + to log resting heart rate and sleep.</p>
              )}
            </>
          )}
        </article>

        {/* 7. Morning Weight + 7-Day Rolling Average Recharts Widget */}
        <article className="col-span-2 bento-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-accent-primary" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-ink-primary">
                  Morning weight & 7d average
                </h2>
                <p className="text-[11px] font-mono text-ink-muted tabular-nums">
                  Target: {convertWeight(profile.target_weight_kg, 'kg', unit, 1)} {unit}
                  {dailySummary.current_7d_avg_kg != null &&
                    ` · 7d avg ${convertWeight(dailySummary.current_7d_avg_kg, 'kg', unit, 1)} ${unit}`}
                </p>
              </div>
            </div>

            <form onSubmit={submitWeight} className="flex items-center gap-1.5">
              <input
                type="number"
                step="0.1"
                aria-label={`Morning weight in ${unit}`}
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder={unit}
                className="w-24 min-h-[40px] rounded-md border border-subtle bg-elevated px-2.5 font-mono text-sm tabular-nums text-ink-primary"
              />
              <button
                type="submit"
                disabled={savingAction === 'weight'}
                className="btn-press min-h-[40px] rounded-md bg-accent-primary px-3 text-xs font-semibold text-accent-onPrimary"
              >
                {savingAction === 'weight' ? 'Saving…' : 'Log'}
              </button>
            </form>
          </div>

          {weightChartData.length >= 2 ? (
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weightChartData}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#8492A6', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    width={38}
                    tick={{ fill: '#8492A6', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#13171E',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="weight"
                    name={`Daily (${unit})`}
                    stroke="#8492A6"
                    strokeWidth={1.5}
                    dot={{ r: 2.5, fill: '#CBD5E1' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="avg"
                    name={`7d Avg (${unit})`}
                    stroke="var(--accent-primary)"
                    strokeWidth={2.5}
                    dot={false}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-subtle bg-elevated/40 p-4 text-center text-xs text-ink-muted">
              Log at least 2 morning weigh-ins to plot your 7-day rolling trend.
            </div>
          )}
        </article>

      </div>
    </div>
  );
}
