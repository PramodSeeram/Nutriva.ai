'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Bell, BellRing, Flame, Moon, Settings, Zap } from 'lucide-react';
import { UnitTogglePill } from '@/components/UnitTogglePill';
import { WeeklyScheduleCard } from '@/components/WeeklyScheduleCard';
import { RecommendedSessionCard } from '@/components/RecommendedSessionCard';
import {
  GymStreakTile,
  HeartRateCard,
  NutritionCard,
  ProgressCard,
  StepsTile,
  TodaySessionTile,
  WaterTile,
  WeightCard,
} from '@/components/dashboard/Widgets';
import { MealPlanCard, SupplementsCard } from '@/components/dashboard/PlanCards';
import { getMealPlan } from '@/lib/api';
import { dayKeyFor, dayTitle, estimateSessionMinutes, isRestDay, localIsoDate } from '@/lib/workoutPlan';
import { convertWeight } from '@/lib/units';
import type {
  CoachNudge,
  DailyMetric,
  DailyMetricsSummary,
  FitbitStatus,
  FoodItem,
  GymMachine,
  MealLog,
  MealPlan,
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
  onLogWhey?: () => Promise<void>;
  onLogSteps: (steps: number) => Promise<void>;
  onLogSleepHr: (sleepHours?: number, restingHr?: number) => Promise<void>;
}

const WEEK_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEK_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** 0–3 dots for how far a value got toward its goal. */
function level(ratio: number): number {
  if (ratio >= 1) return 3;
  if (ratio >= 0.66) return 2;
  if (ratio >= 0.33) return 1;
  return 0;
}

function sleepLevel(hours: number | null | undefined): number {
  if (hours == null) return 0;
  return hours >= 7 ? 3 : hours >= 6 ? 2 : hours >= 5 ? 1 : 0;
}

function currentWeekDates(): string[] {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    return localIsoDate(d);
  });
}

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
  machines = [],
  unit,
  onChangeUnit,
  onLogWeight,
  onAddWater,
  onToggleCreatine,
  onLogWhey,
  onLogSteps,
  onLogSleepHr,
}: ProDashboardProps) {
  const today = dailySummary.today;
  const todayIso = localIsoDate();
  const [mealPlan, setMealPlan] = useState<MealPlan | null>(null);
  useEffect(() => {
    let live = true;
    getMealPlan()
      .then((p) => live && setMealPlan(p))
      .catch(() => live && setMealPlan(null));
    return () => {
      live = false;
    };
  }, [profile.daily_calorie_target, profile.daily_protein_target_g, profile.diet_type]);
  const wheyLoggedToday = todayMeals.reduce(
    (n, meal) =>
      n +
      meal.items
        .filter((it) => it.id === 'whey_scoop' || (it as { food_id?: string }).food_id === 'whey_scoop')
        .reduce((q, it) => q + (it.quantity || 1), 0),
    0
  );
  const [showNudges, setShowNudges] = useState(() => nudges.some((n) => n.priority === 'warning'));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (profile.full_name || '').trim().split(/\s+/)[0];
  const streakDays = dailySummary.streak_days ?? 0;

  const daysToGoal = useMemo(() => {
    if (!profile.goal_date) return null;
    const diff = Math.ceil((new Date(profile.goal_date).getTime() - Date.now()) / 86_400_000);
    return Number.isFinite(diff) ? Math.max(0, diff) : null;
  }, [profile.goal_date]);

  // Each logged exercise is one workout row, so per-day counts drive the streak dots.
  const exercisesByDate = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of recentWorkouts) {
      const iso = localIsoDate(new Date(w.logged_at));
      counts.set(iso, (counts.get(iso) || 0) + 1);
    }
    return counts;
  }, [recentWorkouts]);
  const trainedDates = useMemo(
    () => new Set([...exercisesByDate.keys(), ...(dailySummary.trained_dates || [])]),
    [exercisesByDate, dailySummary.trained_dates]
  );
  const trainedToday = trainedDates.has(todayIso);

  const metricsByDate = useMemo(() => {
    const map = new Map<string, DailyMetric>(dailySummary.history.map((m) => [m.metric_date, m]));
    map.set(today.metric_date, today);
    return map;
  }, [dailySummary.history, today]);

  const stepsTarget = Math.max(1, profile.daily_steps_target || 9000);
  const weightKg = today.morning_weight_kg ?? profile.current_weight_kg;
  // Same rule as the backend nudges: ~35 ml/kg, kept within 2–4 L.
  const waterTarget =
    dailySummary.water_target_l ?? Math.round(Math.min(4, Math.max(2, (weightKg || 70) * 0.035)) * 10) / 10;

  const stepStreak = useMemo(() => {
    const d = new Date();
    if ((metricsByDate.get(localIsoDate(d))?.steps ?? 0) < stepsTarget) d.setDate(d.getDate() - 1);
    let count = 0;
    while ((metricsByDate.get(localIsoDate(d))?.steps ?? 0) >= stepsTarget) {
      count += 1;
      d.setDate(d.getDate() - 1);
    }
    return count;
  }, [metricsByDate, stepsTarget]);

  const week = currentWeekDates();
  const gymWeek = week.map((iso, idx) => ({ iso, label: WEEK_LABELS[idx], exercises: exercisesByDate.get(iso) || (trainedDates.has(iso) ? 1 : 0) }));
  const progressRows = week.map((iso, idx) => {
    const m = metricsByDate.get(iso);
    const meals = iso === todayIso ? todayMeals.length : dailySummary.meal_counts?.[iso] || 0;
    const ex = gymWeek[idx].exercises;
    return {
      day: WEEK_NAMES[idx],
      levels: [
        level((m?.steps || 0) / stepsTarget),
        level((m?.water_liters || 0) / waterTarget),
        ex > 0 ? Math.min(3, Math.ceil(ex / 2)) : 0,
        Math.min(3, meals),
        sleepLevel(m?.sleep_hours),
      ],
    };
  });

  const hrWeek = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const iso = localIsoDate(d);
    const bpm = metricsByDate.get(iso)?.resting_hr;
    return { date: iso, bpm: bpm != null ? Number(bpm) : null };
  });

  const planDay = activePlan?.days?.[dayKeyFor()];
  const sessionState: 'planned' | 'done' | 'rest' | 'none' = !activePlan
    ? 'none'
    : trainedToday
      ? 'done'
      : isRestDay(planDay)
        ? 'rest'
        : 'planned';
  const sessionTitle = activePlan ? dayTitle(planDay).split('(')[0].trim() : 'No split yet';
  const sessionMinutes = sessionState === 'none' || sessionState === 'rest' ? 0 : estimateSessionMinutes(planDay?.exercises);

  const toUnit = (kg: number | null | undefined) => (kg != null ? convertWeight(Number(kg), 'kg', unit, 1) : null);
  const weightChart = [...dailySummary.history]
    .filter((m) => m.morning_weight_kg != null)
    .sort((a, b) => a.metric_date.localeCompare(b.metric_date))
    .slice(-14)
    .map((m) => ({
      date: m.metric_date.slice(5),
      weight: convertWeight(Number(m.morning_weight_kg), 'kg', unit, 1),
      avg: m.rolling_7d_avg_kg != null ? convertWeight(Number(m.rolling_7d_avg_kg), 'kg', unit, 1) : null,
    }));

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
        <UnitTogglePill unit={unit} onChange={onChangeUnit} />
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

      <RecommendedSessionCard plan={activePlan} machines={machines} trainedToday={trainedToday} stepsTarget={stepsTarget} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <TodaySessionTile i={0} title={sessionTitle} minutes={sessionMinutes} state={sessionState} />
        <WaterTile i={1} liters={today.water_liters || 0} target={waterTarget} onAdd={onAddWater} />
        <GymStreakTile i={2} week={gymWeek} />
        <StepsTile
          i={3}
          steps={today.steps || 0}
          target={stepsTarget}
          streak={stepStreak}
          source={fitbitStatus?.connected ? 'Fitbit' : 'manual'}
          onSave={onLogSteps}
        />
        <HeartRateCard i={4} week={hrWeek} sleepHours={today.sleep_hours ?? null} onSave={onLogSleepHr} />
        <ProgressCard i={5} rows={progressRows} />
        <NutritionCard
          i={6}
          eaten={Math.round(mealTotals.calories)}
          target={Math.max(1, profile.daily_calorie_target || 2000)}
          macros={[
            { label: 'Protein', value: Math.round(mealTotals.protein_g), target: profile.daily_protein_target_g },
            { label: 'Carbs', value: Math.round(mealTotals.carbs_g), target: profile.daily_carbs_target_g },
            { label: 'Fat', value: Math.round(mealTotals.fat_g), target: profile.daily_fat_target_g },
          ]}
          meals={todayMeals.map((meal) => ({ id: meal.id, slot: meal.meal_slot, kcal: Math.round(meal.total_calories) }))}
          creatine={null}
        />
        <MealPlanCard i={7} plan={mealPlan} telugu={profile.preferred_language === 'te'} />
        <SupplementsCard
          i={8}
          plan={mealPlan}
          creatineTaken={Boolean(today.creatine_taken)}
          wheyLoggedToday={wheyLoggedToday}
          onToggleCreatine={() => onToggleCreatine(!today.creatine_taken)}
          onLogWhey={onLogWhey}
        />
        <WeightCard
          key={unit}
          i={9}
          unit={unit}
          latest={toUnit(today.morning_weight_kg)}
          avg7d={toUnit(dailySummary.current_7d_avg_kg)}
          target={toUnit(profile.target_weight_kg) ?? 0}
          chart={weightChart}
          initialInput={weightKg ? String(toUnit(weightKg)) : ''}
          onLog={(value) => onLogWeight(convertWeight(value, unit, 'kg', 2))}
        />
      </div>
    </div>
  );
}
