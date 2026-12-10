/**
 * Shared TypeScript contracts for Nutriva.ai frontend & FastAPI integration.
 */

export type UiMode = 'pro' | 'simple';
export type PreferredLanguage = 'en' | 'te' | 'tenglish';
export type WeightUnit = 'kg' | 'lbs';
export type Gender = 'male' | 'female' | 'other';
export type GoalType = 'fat_loss' | 'recomp' | 'muscle_gain' | 'maintenance' | 'wellness';
export type DietType = 'veg' | 'eggetarian' | 'non_veg';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

export interface MedicalFlags {
  diabetes: boolean;
  high_bp: boolean;
  thyroid: boolean;
  kidney_issue: boolean;
  joint_pain: boolean;
}

export interface Profile {
  id: string;
  email?: string;
  full_name: string;
  ui_mode: UiMode;
  preferred_language: PreferredLanguage;
  preferred_weight_unit: WeightUnit;
  gender: Gender;
  age: number;
  verified_height_cm: number;
  current_weight_kg: number;
  target_weight_kg: number;
  goal_date?: string | null;
  onboarded_at?: string | null;
  goal_type: GoalType;
  diet_type: DietType;
  monthly_budget_inr: number;
  activity_level: ActivityLevel;
  medical_flags: MedicalFlags;
  daily_calorie_target: number;
  daily_protein_target_g: number;
  daily_carbs_target_g: number;
  daily_fat_target_g: number;
  daily_steps_target: number;
  push_subscription?: Record<string, unknown> | null;
  estimated_real_tdee?: number | null;
  daily_ai_calls_count?: number;
  daily_ai_calls_limit?: number;
  created_at?: string;
  updated_at?: string;
}

export interface ProfileUpdatePayload {
  full_name?: string;
  ui_mode?: UiMode;
  preferred_language?: PreferredLanguage;
  preferred_weight_unit?: WeightUnit;
  gender?: Gender;
  age?: number;
  verified_height_cm?: number;
  current_weight_kg?: number;
  target_weight_kg?: number;
  goal_date?: string | null;
  goal_type?: GoalType;
  diet_type?: DietType;
  monthly_budget_inr?: number;
  activity_level?: ActivityLevel;
  medical_flags?: MedicalFlags;
  daily_steps_target?: number;
}

export interface NutritionPlan {
  daily_calorie_target: number;
  daily_protein_target_g: number;
  daily_carbs_target_g: number;
  daily_fat_target_g: number;
  daily_steps_target: number;
  bmr: number;
  tdee: number;
  true_bmi: number;
  estimated_weeks_to_goal?: number | null;
  allow_creatine: boolean;
  doctor_clearance_required?: boolean;
  eating_order?: string | null;
  post_meal_walk_mins?: number;
  medication_rule?: string;
  medical_directives: string[];
  guardrail_warnings: string[];
  directives?: string[];
  warnings?: string[];
  calculated_with_verified_height_cm: number;
  profile?: Profile;
}

export interface FoodItem {
  id: string;
  name_en: string;
  name_te?: string;
  aliases?: string[];
  category?: string;
  serving_label: string;
  serving_g: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sodium_mg: number;
  approx_cost_inr: number;
  high_sodium?: boolean;
  high_sugar?: boolean;
  budget_protein?: boolean;
  quantity?: number;
  confidence?: 'high' | 'medium' | 'low';
}

export type MealSlot =
  | 'breakfast'
  | 'lunch'
  | 'snack'
  | 'dinner'
  | 'pre_workout'
  | 'post_workout';

export type OilLevel = 'none' | 'low' | 'medium' | 'high';

export interface AiQuotaInfo {
  used: number;
  limit: number;
  remaining: number;
}

export interface MealAnalysisResponse {
  meal_slot?: string;
  items: FoodItem[];
  suggested_oil_level: OilLevel;
  suggested_oil_tsp: number;
  oil_level?: OilLevel;
  oil_tsp?: number;
  oil_calories?: number;
  oil_fat_g?: number;
  base_calories: number;
  base_protein_g: number;
  base_carbs_g: number;
  base_fat_g: number;
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  total_fiber_g?: number;
  total_sodium_mg?: number;
  ai_confidence: 'high' | 'medium' | 'low';
  clarifying_question?: string | null;
  guardrail_warnings?: string[];
  guardrails?: {
    warnings?: string[];
    flagged_high_sodium?: string[];
    flagged_high_sugar?: string[];
    eating_order?: string | null;
    post_meal_walk_mins?: number;
    medication_rule?: string;
  };
  voice_transcript?: string | null;
  ai_quota?: AiQuotaInfo | null;
}

export interface MealLog {
  id: string;
  user_id: string;
  logged_at: string;
  meal_slot: MealSlot;
  photo_url?: string | null;
  voice_transcript?: string | null;
  items: FoodItem[];
  oil_level: OilLevel;
  oil_tsp: number;
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  ai_confidence: 'high' | 'medium' | 'low';
  user_confirmed: boolean;
  guardrail_warnings?: string[];
}

export type MuscleKey =
  | 'chest'
  | 'front_delts'
  | 'side_delts'
  | 'rear_delts'
  | 'lats'
  | 'upper_back'
  | 'biceps'
  | 'triceps'
  | 'core'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'adductors'
  | 'abductors'
  | 'calves'
  | 'cardio_system';

export type LoadMode =
  | 'total_added'
  | 'per_side'
  | 'pin_stack'
  | 'bodyweight_assist'
  | 'cardio';

export type BodyRegion = 'upper' | 'lower' | 'cardio' | 'mobility';

export interface ExerciseGuide {
  setup: string[];
  steps: string[];
  breathing: string;
  tempo: string;
  mistakes: string[];
}

export interface GymMachine {
  id: string;
  name: string;
  brand: string;
  default_unit: WeightUnit;
  load_mode: LoadMode;
  start_weight_lbs: number;
  start_weight_kg: number;
  body_region: BodyRegion;
  high_impact: boolean;
  axial_load: boolean;
  qr_nfc?: boolean;
  primary_muscles: MuscleKey[];
  secondary_muscles: MuscleKey[];
  notes?: string;
  is_custom?: boolean;
  guide?: ExerciseGuide;
  name_te?: string;
  guide_te?: ExerciseGuide;
}

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface WorkoutPlanExercise {
  machine_id: string;
  exercise_name: string;
  target_sets: number;
  target_rep_min: number;
  target_rep_max: number;
  default_unit: WeightUnit;
  load_mode: LoadMode;
  include_start_weight: boolean;
  rest_seconds: number;
  duration_mins?: number;
  notes?: string;
}

export interface WorkoutPlanDay {
  title?: string;
  label?: string;
  focus?: string;
  is_rest_day?: boolean;
  is_rest?: boolean;
  exercises: WorkoutPlanExercise[];
}

export interface WorkoutPlan {
  id: string;
  user_id?: string;
  name: string;
  is_active: boolean;
  days: Partial<Record<DayKey | string, WorkoutPlanDay>>;
  guardrail_swaps?: string[];
  created_at?: string;
  updated_at?: string;
}

export type WorkoutSetType = 'warmup' | 'working' | 'dropset' | 'failure';

export interface WorkoutSet {
  set_number: number;
  set_type: WorkoutSetType;
  entered_weight: number;
  entered_unit: WeightUnit;
  normalized_added_kg?: number;
  total_effective_kg?: number;
  reps: number;
  rpe?: number | null;
  completed?: boolean;
  is_pr?: boolean;
}

export interface CardioMetrics {
  duration_mins: number;
  distance_km?: number | null;
  speed_kmh?: number | null;
  incline_pct?: number | null;
  floors?: number | null;
  avg_hr?: number | null;
  calories?: number | null;
}

export interface WorkoutLog {
  id: string;
  user_id: string;
  plan_id?: string | null;
  day_key: DayKey | 'adhoc';
  logged_at: string;
  machine_id: string;
  exercise_name: string;
  input_unit: WeightUnit;
  load_mode: LoadMode;
  include_start_weight: boolean;
  sets: WorkoutSet[];
  total_working_sets: number;
  total_volume_kg: number;
  best_set_weight_kg: number;
  estimated_1rm_kg: number;
  duration_mins: number;
  cardio_metrics?: CardioMetrics | null;
  notes: string;
  source: 'manual' | 'voice' | 'photo' | 'fitbit' | 'health_connect';
  new_prs?: string[];
}

export interface OverloadRecommendation {
  machine_id: string;
  exercise_name?: string;
  action: 'increase' | 'hold' | 'deload' | 'recovery_reduce';
  recommended_weight_kg: number;
  recommended_weight_lbs: number;
  delta_kg: number;
  delta_lbs: number;
  reason: string;
  sleep_override_active: boolean;
  sleep_hours?: number | null;
}

export interface ExerciseProgressPoint {
  id?: string;
  date: string;
  logged_at: string;
  day_key?: string;
  estimated_1rm_kg: number;
  best_set_weight_kg: number;
  total_volume_kg: number;
  estimated_1rm_display?: number;
  best_set_weight_display?: number;
  total_volume_display?: number;
  total_working_sets: number;
  is_pr?: boolean;
  sets: WorkoutSet[];
  input_unit: WeightUnit;
  load_mode?: LoadMode;
  duration_mins?: number;
  cardio_metrics?: CardioMetrics | null;
  notes?: string;
}

export interface ExerciseProgressResponse {
  machine_id: string;
  machine?: GymMachine | null;
  display_unit?: WeightUnit;
  total_sessions?: number;
  all_time_best_1rm_kg: number;
  all_time_best_weight_kg: number;
  all_time_best_volume_kg: number;
  estimated_1rm_kg?: number;
  best_set_weight_kg?: number;
  total_volume_kg?: number;
  history: ExerciseProgressPoint[];
  series?: ExerciseProgressPoint[];
  overload_recommendation?: OverloadRecommendation | null;
}

export interface DailyMetric {
  id?: string;
  user_id?: string;
  metric_date: string;
  morning_weight_kg?: number | null;
  rolling_7d_avg_kg?: number | null;
  weight_7d_avg_kg?: number | null;
  water_liters: number;
  steps: number;
  sleep_hours?: number | null;
  resting_hr?: number | null;
  active_calories: number;
  creatine_taken: boolean;
  fitbit_synced_at?: string | null;
}

export interface DailyMetricsSummary {
  today: DailyMetric;
  history: DailyMetric[];
  current_7d_avg_kg?: number | null;
  latest_weight_7d_avg_kg?: number | null;
  previous_7d_avg_kg?: number | null;
  streak_days?: number;
  water_target_l?: number;
  meal_counts?: Record<string, number>;
  trained_dates?: string[];
}

export interface AccuniqSegment {
  mass_kg?: number | null;
  percent?: number | null;
  rating?: string | null;
}

export interface AccuniqScan {
  id: string;
  user_id?: string;
  scan_date: string;
  machine_model: string;
  scanned_height_cm?: number | null;
  verified_height_cm?: number | null;
  height_discrepancy_detected?: boolean;
  height_discrepancy_cm?: number | null;
  weight_kg: number;
  smm_kg: number;
  body_fat_mass_kg: number;
  pbf_percent: number;
  fat_free_mass_kg?: number | null;
  total_body_water_l?: number | null;
  protein_kg?: number | null;
  minerals_kg?: number | null;
  visceral_fat_level?: number | null;
  visceral_fat_area_cm2?: number | null;
  visceral_fat_mass_kg?: number | null;
  abdominal_circ_cm?: number | null;
  whr?: number | null;
  ecw_ratio?: number | null;
  scan_bmi?: number | null;
  adjusted_bmi?: number | null;
  scan_bmr?: number | null;
  adjusted_bmr?: number | null;
  total_score?: number | null;
  bio_age?: number | null;
  segmental_data: Record<string, AccuniqSegment>;
  image_url?: string | null;
  created_at?: string;
}

export interface VoicePendingAction {
  action_type: 'log_meal' | 'log_workout' | 'log_water' | 'log_weight' | 'none';
  summary: string;
  payload: Record<string, unknown>;
  requires_confirmation: boolean;
}

export interface VoiceChatResponse {
  reply_text: string;
  language: PreferredLanguage;
  audio_base64?: string | null;
  audio_mime_type?: string | null;
  speech_configured: boolean;
  pending_action?: VoicePendingAction | null;
  ai_quota?: AiQuotaInfo | null;
  guardrail_notes?: string[];
}

export interface CoachNudge {
  id?: string;
  title: string;
  message: string;
  category: 'hydration' | 'protein' | 'recovery' | 'steps' | 'meal' | 'medical' | 'tdee';
  priority: 'info' | 'action' | 'warning';
  created_at?: string;
  action_href?: string;
}

export interface FitbitStatus {
  connected: boolean;
  fitbit_user_id?: string | null;
  last_synced_at?: string | null;
  configured: boolean;
  steps?: number | null;
  sleep_hours?: number | null;
  resting_hr?: number | null;
  active_calories?: number | null;
}

export interface RecoveryBannerResponse {
  sleep_override_active: boolean;
  sleep_hours?: number | null;
  message?: string | null;
  reduction_percent: number;
}

export interface AuthSessionResponse {
  access_token: string;
  token_type: string;
  user_id: string;
  email: string;
  profile: Profile;
}

export interface MealPlanItem {
  food_id: string;
  name_en: string;
  name_te: string;
  serving_label: string;
  quantity: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface MealPlan {
  diet_type: DietType;
  targets: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  slots: {
    slot: 'breakfast' | 'lunch' | 'snack' | 'dinner';
    target_kcal: number;
    items: MealPlanItem[];
    totals: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  }[];
  totals: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  protein_gap_g: number;
  supplements: {
    creatine: { allowed: boolean; dose_g: number; timing: string };
    whey: { allowed: boolean; scoops: number; protein_g_per_scoop: number; reason: string };
    note: string | null;
  };
  basis: {
    bmr?: number;
    tdee?: number;
    bmr_method?: 'katch_mcardle_scan' | 'mifflin_st_jeor';
    lean_mass_kg?: number | null;
    body_fat_percent?: number | null;
  };
}

export interface Recipe {
  title: string;
  time_mins: number;
  servings: number;
  ingredients: { item: string; quantity: string }[];
  steps: string[];
  per_serving: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  missing: string[];
}
