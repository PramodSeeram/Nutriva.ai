import type {
  AccuniqScan,
  AuthSessionResponse,
  CoachNudge,
  DailyMetric,
  DailyMetricsSummary,
  ExerciseProgressResponse,
  FitbitStatus,
  FoodItem,
  GymMachine,
  MealAnalysisResponse,
  MealLog,
  MealSlot,
  NutritionPlan,
  OilLevel,
  Profile,
  ProfileUpdatePayload,
  RecoveryBannerResponse,
  VoiceChatResponse,
  WorkoutLog,
  WorkoutPlan,
  MealPlan,
  Recipe,
} from '@/types/nutriva';
import { getSupabaseClient } from '@/lib/supabase';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';
const TOKEN_STORAGE_KEY = 'nutriva_access_token';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function resolveAuthToken(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        return data.session.access_token;
      }
    } catch {
      // Fall back to locally issued invite-gated session token
    }
  }
  return getStoredToken();
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  requireAuth = true
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (requireAuth) {
    const token = await resolveAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      if (typeof payload?.detail === 'string') {
        detail = payload.detail;
      } else if (typeof payload?.message === 'string') {
        detail = payload.message;
      }
    } catch {
      // Keep default HTTP message
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

// --- Auth ---
export async function verifyInviteCode(inviteCode: string): Promise<{ valid: boolean; message?: string }> {
  return request('/api/auth/verify-invite', {
    method: 'POST',
    body: JSON.stringify({ invite_code: inviteCode }),
  }, false);
}

export async function createInviteSession(payload: {
  invite_code: string;
  email: string;
  full_name?: string;
}): Promise<AuthSessionResponse> {
  const session = await request<AuthSessionResponse>(
    '/api/auth/session',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    false
  );
  setStoredToken(session.access_token);
  return session;
}

// --- Profile & Nutrition ---
export async function getProfile(): Promise<Profile> {
  return request<Profile>('/api/nutrition/profile');
}

export async function updateProfile(payload: ProfileUpdatePayload): Promise<Profile> {
  return request<Profile>('/api/nutrition/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function calculateNutritionPlan(
  payload?: ProfileUpdatePayload
): Promise<NutritionPlan> {
  const raw = await request<NutritionPlan>('/api/nutrition/plan', {
    method: 'POST',
    body: JSON.stringify({
      weight_kg: payload?.current_weight_kg,
      verified_height_cm: payload?.verified_height_cm,
      age: payload?.age,
      gender: payload?.gender,
      activity_level: payload?.activity_level,
      goal_type: payload?.goal_type,
      target_weight_kg: payload?.target_weight_kg,
      goal_date: payload?.goal_date,
      medical_flags: payload?.medical_flags,
    }),
  });
  return {
    ...raw,
    medical_directives: raw.medical_directives || raw.directives || [],
    guardrail_warnings: raw.guardrail_warnings || raw.warnings || [],
    calculated_with_verified_height_cm:
      raw.calculated_with_verified_height_cm ||
      raw.profile?.verified_height_cm ||
      payload?.verified_height_cm ||
      0,
  };
}

export async function getDailyMetrics(days = 30): Promise<DailyMetricsSummary> {
  const raw = await request<
    DailyMetricsSummary | { metrics?: DailyMetric[]; today?: DailyMetric; history?: DailyMetric[]; latest_weight_7d_avg_kg?: number | null }
  >(`/api/nutrition/daily-metrics?days=${days}`);
  const normalizeMetric = (m: DailyMetric): DailyMetric => ({
    ...m,
    rolling_7d_avg_kg: m.rolling_7d_avg_kg ?? m.weight_7d_avg_kg ?? null,
  });
  if ('today' in raw && raw.today) {
    const summary = raw as DailyMetricsSummary;
    return {
      ...summary,
      today: normalizeMetric(summary.today),
      history: (summary.history || []).map(normalizeMetric),
      current_7d_avg_kg: summary.current_7d_avg_kg ?? summary.latest_weight_7d_avg_kg ?? null,
    };
  }
  const history = (
    (raw as { metrics?: DailyMetric[]; history?: DailyMetric[] }).history ||
    (raw as { metrics?: DailyMetric[] }).metrics ||
    []
  ).map(normalizeMetric);
  const todayStr = new Date().toISOString().slice(0, 10);
  const today = history.find((m) => m.metric_date === todayStr) ||
    history[0] || {
      metric_date: todayStr,
      water_liters: 0,
      steps: 0,
      active_calories: 0,
      creatine_taken: false,
    };
  return {
    today,
    history,
    current_7d_avg_kg: (raw as { latest_weight_7d_avg_kg?: number | null }).latest_weight_7d_avg_kg ?? null,
  };
}

export async function upsertDailyMetrics(payload: {
  metric_date?: string;
  morning_weight_kg?: number;
  water_liters?: number;
  add_water_liters?: number;
  water_delta_liters?: number;
  steps?: number;
  sleep_hours?: number;
  resting_hr?: number;
  active_calories?: number;
  creatine_taken?: boolean;
}): Promise<DailyMetric> {
  const body = {
    metric_date: payload.metric_date,
    morning_weight_kg: payload.morning_weight_kg,
    water_liters: payload.water_liters,
    water_delta_liters: payload.water_delta_liters ?? payload.add_water_liters,
    steps: payload.steps,
    sleep_hours: payload.sleep_hours,
    resting_hr: payload.resting_hr,
    active_calories: payload.active_calories,
    creatine_taken: payload.creatine_taken,
  };
  const res = await request<DailyMetric | { metric: DailyMetric }>('/api/nutrition/daily-metrics', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return 'metric' in res ? res.metric : res;
}

// --- Meals ---
export async function listFoods(query = ''): Promise<FoodItem[]> {
  const qs = query ? `?q=${encodeURIComponent(query)}` : '';
  const res = await request<FoodItem[] | { foods: FoodItem[] }>(`/api/meals/foods${qs}`);
  return Array.isArray(res) ? res : res.foods || [];
}

export async function analyzeMeal(payload: {
  meal_slot: MealSlot;
  description?: string;
  image_base64?: string;
  voice_transcript?: string;
  oil_level?: OilLevel;
  oil_tsp?: number;
  portion_multiplier?: number;
  selected_items?: FoodItem[];
}): Promise<MealAnalysisResponse> {
  const normalizedSlot =
    payload.meal_slot === 'pre_workout' || payload.meal_slot === 'post_workout'
      ? 'snack'
      : payload.meal_slot;
  const raw = await request<MealAnalysisResponse>('/api/meals/analyze', {
    method: 'POST',
    body: JSON.stringify({
      meal_slot: normalizedSlot,
      description: payload.description,
      image_base64: payload.image_base64,
      voice_transcript: payload.voice_transcript,
      oil_level: payload.oil_level || 'low',
      oil_tsp: payload.oil_tsp,
      portion_multiplier: payload.portion_multiplier || 1.0,
      selected_items: payload.selected_items?.map((item) => ({
        food_id: item.id,
        name_en: item.name_en,
        name_te: item.name_te || '',
        serving_label: item.serving_label,
        quantity: item.quantity || 1,
        calories: item.calories,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        fiber_g: item.fiber_g,
        sodium_mg: item.sodium_mg,
        high_sodium: Boolean(item.high_sodium),
        high_sugar: Boolean(item.high_sugar),
      })),
    }),
  });
  const oilCal = raw.oil_calories ?? (raw.oil_tsp ?? raw.suggested_oil_tsp ?? 0.5) * 45;
  const oilFat = raw.oil_fat_g ?? (raw.oil_tsp ?? raw.suggested_oil_tsp ?? 0.5) * 5;
  return {
    ...raw,
    suggested_oil_level: raw.suggested_oil_level || raw.oil_level || 'low',
    suggested_oil_tsp: raw.suggested_oil_tsp ?? raw.oil_tsp ?? 0.5,
    base_calories: raw.base_calories ?? Math.max(0, Math.round(raw.total_calories - oilCal)),
    base_protein_g: raw.base_protein_g ?? raw.total_protein_g,
    base_carbs_g: raw.base_carbs_g ?? raw.total_carbs_g,
    base_fat_g: raw.base_fat_g ?? Math.max(0, Number((raw.total_fat_g - oilFat).toFixed(1))),
    guardrail_warnings: raw.guardrail_warnings || raw.guardrails?.warnings || [],
  };
}

export async function confirmMeal(payload: {
  meal_slot: MealSlot;
  items: FoodItem[];
  oil_level: OilLevel;
  oil_tsp: number;
  portion_multiplier?: number;
  voice_transcript?: string | null;
  photo_url?: string | null;
  ai_confidence?: 'high' | 'medium' | 'low';
}): Promise<MealLog> {
  const normalizedSlot =
    payload.meal_slot === 'pre_workout' || payload.meal_slot === 'post_workout'
      ? 'snack'
      : payload.meal_slot;
  const res = await request<MealLog | { meal: MealLog }>('/api/meals/confirm', {
    method: 'POST',
    body: JSON.stringify({
      meal_slot: normalizedSlot,
      photo_url: payload.photo_url,
      voice_transcript: payload.voice_transcript,
      oil_level: payload.oil_level,
      oil_tsp: payload.oil_tsp,
      portion_multiplier: payload.portion_multiplier || 1.0,
      ai_confidence: payload.ai_confidence || 'high',
      items: payload.items.map((item) => ({
        food_id: item.id,
        name_en: item.name_en,
        name_te: item.name_te || '',
        serving_label: item.serving_label,
        quantity: item.quantity || 1,
        calories: item.calories,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        fiber_g: item.fiber_g,
        sodium_mg: item.sodium_mg,
        high_sodium: Boolean(item.high_sodium),
        high_sugar: Boolean(item.high_sugar),
      })),
    }),
  });
  return 'meal' in res ? res.meal : res;
}

export async function getTodayMeals(): Promise<{
  meals: MealLog[];
  totals: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
}> {
  const raw = await request<{
    meals?: MealLog[];
    totals?: { calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number; total_calories?: number; total_protein_g?: number; total_carbs_g?: number; total_fat_g?: number };
  }>('/api/meals/today');
  const meals = raw.meals || [];
  const totals = {
    calories: raw.totals?.calories ?? raw.totals?.total_calories ?? meals.reduce((s, m) => s + (m.total_calories || 0), 0),
    protein_g: raw.totals?.protein_g ?? raw.totals?.total_protein_g ?? meals.reduce((s, m) => s + (m.total_protein_g || 0), 0),
    carbs_g: raw.totals?.carbs_g ?? raw.totals?.total_carbs_g ?? meals.reduce((s, m) => s + (m.total_carbs_g || 0), 0),
    fat_g: raw.totals?.fat_g ?? raw.totals?.total_fat_g ?? meals.reduce((s, m) => s + (m.total_fat_g || 0), 0),
  };
  return { meals, totals };
}

// --- Workouts ---
export async function listMachines(): Promise<GymMachine[]> {
  const res = await request<GymMachine[] | { machines: GymMachine[] }>('/api/workouts/machines');
  return Array.isArray(res) ? res : res.machines || [];
}

export async function createCustomMachine(payload: Omit<GymMachine, 'is_custom'>): Promise<GymMachine> {
  return request<GymMachine>('/api/workouts/machines', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listWorkoutPresets(): Promise<WorkoutPlan[]> {
  const res = await request<WorkoutPlan[] | { presets: WorkoutPlan[] }>('/api/workouts/presets');
  return Array.isArray(res) ? res : res.presets || [];
}

export async function listWorkoutPlans(): Promise<WorkoutPlan[]> {
  const res = await request<WorkoutPlan[] | { plans: WorkoutPlan[] }>('/api/workouts/plans');
  return Array.isArray(res) ? res : res.plans || [];
}

export async function saveWorkoutPlan(
  plan: Omit<WorkoutPlan, 'id'> & { id?: string }
): Promise<WorkoutPlan> {
  const method = plan.id ? 'PUT' : 'POST';
  const res = await request<WorkoutPlan | { plan: WorkoutPlan }>('/api/workouts/plans', {
    method,
    body: JSON.stringify(plan),
  });
  return 'plan' in res ? res.plan : res;
}

export async function listWorkoutSessions(limit = 20): Promise<WorkoutLog[]> {
  const res = await request<WorkoutLog[] | { sessions: WorkoutLog[] }>(
    `/api/workouts/sessions?limit=${limit}`
  );
  return Array.isArray(res) ? res : res.sessions || [];
}

export async function logWorkoutSession(payload: {
  plan_id?: string | null;
  day_key?: string;
  machine_id: string;
  exercise_name: string;
  input_unit: 'kg' | 'lbs';
  load_mode: GymMachine['load_mode'];
  include_start_weight: boolean;
  sets: {
    set_number: number;
    set_type: 'warmup' | 'working' | 'dropset' | 'failure';
    entered_weight: number;
    entered_unit: 'kg' | 'lbs';
    reps: number;
    rpe?: number | null;
  }[];
  duration_mins?: number;
  cardio_metrics?: WorkoutLog['cardio_metrics'];
  notes?: string;
  source?: WorkoutLog['source'];
}): Promise<WorkoutLog> {
  const res = await request<
    WorkoutLog | { session: WorkoutLog; pr_earned?: boolean; pr_sets?: unknown[] }
  >('/api/workouts/sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if ('session' in res) {
    return {
      ...res.session,
      new_prs: res.pr_earned ? ['New Personal Record'] : [],
    };
  }
  return res;
}

export async function getExerciseProgress(
  machineId: string,
  unit?: 'kg' | 'lbs'
): Promise<ExerciseProgressResponse> {
  const qs = unit ? `?unit=${encodeURIComponent(unit)}` : '';
  const raw = await request<ExerciseProgressResponse>(
    `/api/workouts/progress/${encodeURIComponent(machineId)}${qs}`
  );
  const points = (raw.history || raw.series || []).map((pt) => ({
    ...pt,
    date: pt.date || (pt.logged_at ? pt.logged_at.slice(0, 10) : ''),
  }));
  return {
    ...raw,
    all_time_best_1rm_kg: raw.all_time_best_1rm_kg ?? raw.estimated_1rm_kg ?? 0,
    all_time_best_weight_kg: raw.all_time_best_weight_kg ?? raw.best_set_weight_kg ?? 0,
    all_time_best_volume_kg: raw.all_time_best_volume_kg ?? raw.total_volume_kg ?? 0,
    history: points,
    series: points,
  };
}

export async function getRecoveryBanner(): Promise<RecoveryBannerResponse> {
  return request<RecoveryBannerResponse>('/api/workouts/recovery-banner');
}

// --- Voice & AI Coach ---
export async function voiceStt(formData: FormData): Promise<{ transcript: string; language: string; speech_configured: boolean }> {
  return request('/api/voice/stt', {
    method: 'POST',
    body: formData,
  });
}

export async function voiceChat(payload: {
  message: string;
  language?: 'en' | 'te' | 'tenglish';
  include_tts?: boolean;
}): Promise<VoiceChatResponse> {
  return request<VoiceChatResponse>('/api/voice/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function confirmVoiceAction(payload: {
  action_type: string;
  payload: Record<string, unknown>;
}): Promise<{ status: string; message: string; record?: unknown }> {
  return request('/api/voice/confirm-action', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getCoachNudges(): Promise<CoachNudge[]> {
  return request<CoachNudge[]>('/api/coach/nudges/me');
}

export async function subscribeWebPush(subscription: PushSubscriptionJSON): Promise<{ status: string }> {
  return request('/api/coach/push-subscribe', {
    method: 'POST',
    body: JSON.stringify({ subscription }),
  });
}

// --- ACCUNIQ BC380 Scans ---
export async function parseAccuniqScan(payload: {
  image_base64: string;
}): Promise<AccuniqScan> {
  return request<AccuniqScan>('/api/scans/accuniq', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function saveAccuniqScan(
  scan: Omit<AccuniqScan, 'id'>
): Promise<AccuniqScan> {
  return request<AccuniqScan>('/api/scans/save', {
    method: 'POST',
    body: JSON.stringify(scan),
  });
}

export async function getScanHistory(): Promise<AccuniqScan[]> {
  return request<AccuniqScan[]>('/api/scans/history');
}

// --- Fitbit PKCE ---
export async function getFitbitStatus(): Promise<FitbitStatus> {
  return request<FitbitStatus>('/api/fitbit/status');
}

export async function startFitbitConnect(): Promise<{ authorize_url: string }> {
  return request<{ authorize_url: string }>('/api/fitbit/connect', {
    method: 'POST',
  });
}

export async function syncFitbitNow(): Promise<{ status: string; metrics?: DailyMetric }> {
  return request('/api/fitbit/sync', {
    method: 'POST',
  });
}

export async function getMealPlan(): Promise<MealPlan> {
  return request<MealPlan>('/api/nutrition/meal-plan');
}

export async function suggestRecipes(ingredients: string): Promise<{ recipes: Recipe[]; source: 'ai' | 'built_in' }> {
  return request('/api/nutrition/recipes', { method: 'POST', body: JSON.stringify({ ingredients }) });
}
