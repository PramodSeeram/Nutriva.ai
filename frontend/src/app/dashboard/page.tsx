'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ApiError,
  getCoachNudges,
  getDailyMetrics,
  getFitbitStatus,
  getProfile,
  getRecoveryBanner,
  confirmMeal,
  getTodayMeals,
  listFoods,
  listMachines,
  listWorkoutPlans,
  listWorkoutSessions,
  updateProfile,
  upsertDailyMetrics,
} from '@/lib/api';
import { BottomNav } from '@/components/BottomNav';
import { ProDashboard } from '@/components/ProDashboard';
import { SimpleDashboard } from '@/components/SimpleDashboard';
import type {
  CoachNudge,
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

export default function DashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [dailySummary, setDailySummary] = useState<DailyMetricsSummary | null>(null);
  const [todayMeals, setTodayMeals] = useState<MealLog[]>([]);
  const [mealTotals, setMealTotals] = useState({
    calories: 0,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
  });
  const [activePlan, setActivePlan] = useState<WorkoutPlan | null>(null);
  const [recentWorkouts, setRecentWorkouts] = useState<WorkoutLog[]>([]);
  const [nudges, setNudges] = useState<CoachNudge[]>([]);
  const [fitbitStatus, setFitbitStatus] = useState<FitbitStatus | null>(null);
  const [recoveryBanner, setRecoveryBanner] = useState<RecoveryBannerResponse | null>(null);
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [machines, setMachines] = useState<GymMachine[]>([]);
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const prof = await getProfile();
      if (!prof.onboarded_at) {
        router.replace('/onboarding');
        return;
      }
      setProfile(prof);
      setUnit(prof.preferred_weight_unit || 'kg');
      document.documentElement.setAttribute(
        'data-ui-mode',
        prof.ui_mode === 'simple' ? 'simple' : 'pro'
      );
      window.localStorage.setItem('nutriva_ui_mode', prof.ui_mode);

      const [metricsRes, mealsRes, plansRes, sessionsRes, nudgesRes, fitbitRes, recoveryRes, foodsRes, machinesRes] =
        await Promise.allSettled([
          getDailyMetrics(30),
          getTodayMeals(),
          listWorkoutPlans(),
          // Each exercise is its own log row, so a week of training needs well over 20 rows.
          listWorkoutSessions(120),
          getCoachNudges(),
          getFitbitStatus(),
          getRecoveryBanner(),
          listFoods(''),
          listMachines(),
        ]);

      if (metricsRes.status === 'fulfilled') {
        setDailySummary(metricsRes.value);
      } else {
        const todayStr = new Date().toISOString().slice(0, 10);
        setDailySummary({
          today: {
            metric_date: todayStr,
            water_liters: 0,
            steps: 0,
            active_calories: 0,
            creatine_taken: false,
          },
          history: [],
        });
      }

      if (mealsRes.status === 'fulfilled') {
        setTodayMeals(mealsRes.value.meals);
        setMealTotals(mealsRes.value.totals);
      }
      if (plansRes.status === 'fulfilled') {
        const active =
          plansRes.value.find((p) => p.is_active) || plansRes.value[0] || null;
        setActivePlan(active);
      }
      if (sessionsRes.status === 'fulfilled') {
        setRecentWorkouts(sessionsRes.value);
      }
      if (nudgesRes.status === 'fulfilled') {
        setNudges(nudgesRes.value);
      }
      if (fitbitRes.status === 'fulfilled') {
        setFitbitStatus(fitbitRes.value);
      }
      if (recoveryRes.status === 'fulfilled') {
        setRecoveryBanner(recoveryRes.value);
      }
      if (foodsRes.status === 'fulfilled') {
        setFoods(foodsRes.value);
      }
      if (machinesRes.status === 'fulfilled') {
        setMachines(machinesRes.value);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiError
          ? err.detail
          : 'Unable to load dashboard. Check that the backend API is running.'
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleChangeUnit(next: WeightUnit) {
    setUnit(next);
    try {
      const updated = await updateProfile({ preferred_weight_unit: next });
      setProfile(updated);
    } catch {
      // Keep UI responsive
    }
  }

  async function handleLogWeight(weightKg: number) {
    await upsertDailyMetrics({ morning_weight_kg: weightKg });
    const refreshed = await getDailyMetrics(30);
    setDailySummary(refreshed);
  }

  async function handleAddWater(deltaLiters: number) {
    await upsertDailyMetrics({ water_delta_liters: deltaLiters });
    const refreshed = await getDailyMetrics(30);
    setDailySummary(refreshed);
  }

  async function handleToggleCreatine(taken: boolean) {
    await upsertDailyMetrics({ creatine_taken: taken });
    const refreshed = await getDailyMetrics(30);
    setDailySummary(refreshed);
  }

  // Whey is logged as a food so its protein lands in today's meal totals.
  async function handleLogWhey() {
    const whey = foods.find((f) => f.id === 'whey_scoop') || (await listFoods('whey')).find((f) => f.id === 'whey_scoop');
    if (!whey) return;
    await confirmMeal({ meal_slot: 'snack', items: [{ ...whey, quantity: 1 }], oil_level: 'none', oil_tsp: 0 });
    const meals = await getTodayMeals();
    setTodayMeals(meals.meals);
    setMealTotals(meals.totals);
  }

  async function handleLogSteps(steps: number) {
    await upsertDailyMetrics({ steps });
    const refreshed = await getDailyMetrics(30);
    setDailySummary(refreshed);
  }

  async function handleLogSleepHr(sleepHours?: number, restingHr?: number) {
    await upsertDailyMetrics({ sleep_hours: sleepHours, resting_hr: restingHr });
    const refreshed = await getDailyMetrics(30);
    setDailySummary(refreshed);
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-canvas px-4 pt-6 safe-bottom-nav">
        <div className="mx-auto max-w-md md:max-w-3xl space-y-4">
          <div className="h-12 w-48 rounded-lg bg-surface" />
          <div className="grid grid-cols-2 gap-3.5">
            <div className="h-44 rounded-[26px] bg-surface" />
            <div className="h-44 rounded-[26px] bg-surface" />
          </div>
          <div className="h-44 rounded-[22px] bg-surface" />
        </div>
      </main>
    );
  }

  if (error || !profile || !dailySummary) {
    return (
      <main className="min-h-screen bg-canvas flex items-center justify-center px-4">
        <div className="bento-card p-6 max-w-md w-full space-y-3 text-center">
          <p className="text-sm text-accent-danger">{error || 'Dashboard unavailable'}</p>
          <button
            type="button"
            onClick={() => router.push('/login')}
            className="btn-press min-h-[44px] rounded-md bg-accent-primary px-4 text-sm font-semibold text-accent-onPrimary"
          >
            Go to sign in
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-canvas">
      {profile.ui_mode === 'simple' ? (
        <SimpleDashboard
          profile={profile}
          dailySummary={dailySummary}
          todayMeals={todayMeals}
          nudges={nudges}
          activePlan={activePlan}
          machines={machines}
          onAddWater={handleAddWater}
          onLogSteps={handleLogSteps}
        />
      ) : (
        <ProDashboard
          profile={profile}
          dailySummary={dailySummary}
          todayMeals={todayMeals}
          mealTotals={mealTotals}
          activePlan={activePlan}
          recentWorkouts={recentWorkouts}
          nudges={nudges}
          fitbitStatus={fitbitStatus}
          recoveryBanner={recoveryBanner}
          availableFoods={foods}
          machines={machines}
          onRecordMeal={() => router.push('/log/meal')}
          unit={unit}
          onChangeUnit={handleChangeUnit}
          onLogWeight={handleLogWeight}
          onAddWater={handleAddWater}
          onToggleCreatine={handleToggleCreatine}
          onLogWhey={handleLogWhey}
          onLogSteps={handleLogSteps}
          onLogSleepHr={handleLogSleepHr}
        />
      )}
      <BottomNav mode={profile.ui_mode} language={profile.preferred_language} />
    </main>
  );
}
