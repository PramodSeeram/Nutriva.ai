import type { DayKey, WorkoutPlanDay, WorkoutPlanExercise } from '@/types/nutriva';

export const WEEK_DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const JS_DAY_TO_KEY: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** YYYY-MM-DD in the device's local timezone (toISOString() would shift IST mornings to yesterday). */
export function localIsoDate(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayKeyFor(date: Date = new Date()): DayKey {
  return JS_DAY_TO_KEY[date.getDay()];
}

export function isRestDay(day: WorkoutPlanDay | undefined): boolean {
  return Boolean(day?.is_rest_day || day?.is_rest || !day?.exercises?.length);
}

export function dayTitle(day: WorkoutPlanDay | undefined): string {
  return day?.title || day?.label || (isRestDay(day) ? 'Rest' : 'Workout');
}

// shortcut: assumes ~40s of work per set; switch to logged durations once sessions record them.
const SECONDS_PER_SET = 40;

export function estimateSessionMinutes(exercises: WorkoutPlanExercise[] = []): number {
  const seconds = exercises.reduce((sum, ex) => {
    if (ex.duration_mins) return sum + ex.duration_mins * 60;
    return sum + (ex.target_sets || 0) * (SECONDS_PER_SET + (ex.rest_seconds || 0));
  }, 0);
  return Math.round(seconds / 60);
}
