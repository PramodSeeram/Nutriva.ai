-- Nutriva.ai Complete PostgreSQL Schema & Row-Level Security (Supabase Mumbai ap-south-1)
-- Run in Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  ui_mode TEXT NOT NULL DEFAULT 'pro' CHECK (ui_mode IN ('pro', 'simple')),
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'tenglish')),
  preferred_weight_unit TEXT NOT NULL DEFAULT 'kg' CHECK (preferred_weight_unit IN ('kg', 'lbs')),
  gender TEXT NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female', 'other')),
  age INTEGER NOT NULL DEFAULT 30 CHECK (age BETWEEN 10 AND 120),
  verified_height_cm NUMERIC(6, 2) NOT NULL DEFAULT 170.00 CHECK (verified_height_cm BETWEEN 90 AND 250),
  current_weight_kg NUMERIC(6, 2) NOT NULL DEFAULT 70.00 CHECK (current_weight_kg BETWEEN 25 AND 350),
  target_weight_kg NUMERIC(6, 2) NOT NULL DEFAULT 70.00 CHECK (target_weight_kg BETWEEN 25 AND 350),
  goal_date DATE,
  goal_type TEXT NOT NULL DEFAULT 'recomp' CHECK (goal_type IN ('fat_loss', 'recomp', 'muscle_gain', 'maintenance', 'wellness')),
  diet_type TEXT NOT NULL DEFAULT 'non_veg' CHECK (diet_type IN ('veg', 'eggetarian', 'non_veg')),
  monthly_budget_inr INTEGER NOT NULL DEFAULT 10000 CHECK (monthly_budget_inr >= 0),
  activity_level TEXT NOT NULL DEFAULT 'moderate' CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  medical_flags JSONB NOT NULL DEFAULT '{"diabetes": false, "high_bp": false, "thyroid": false, "kidney_issue": false, "joint_pain": false}'::jsonb,
  daily_calorie_target INTEGER NOT NULL DEFAULT 2100,
  daily_protein_target_g INTEGER NOT NULL DEFAULT 150,
  daily_carbs_target_g INTEGER NOT NULL DEFAULT 210,
  daily_fat_target_g INTEGER NOT NULL DEFAULT 65,
  daily_steps_target INTEGER NOT NULL DEFAULT 9000,
  push_subscription JSONB,
  onboarded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Idempotent upgrade for databases created before the onboarding gate.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- 2. WORKOUT PLANS
CREATE TABLE IF NOT EXISTS public.workout_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  days JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workout_plans_user_active ON public.workout_plans(user_id, is_active);

CREATE TRIGGER trg_workout_plans_updated_at
  BEFORE UPDATE ON public.workout_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.workout_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workout_plans_own_all" ON public.workout_plans
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3. WORKOUT LOGS
CREATE TABLE IF NOT EXISTS public.workout_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES public.workout_plans(id) ON DELETE SET NULL,
  day_key TEXT NOT NULL DEFAULT 'adhoc' CHECK (day_key IN ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'adhoc')),
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  machine_id TEXT NOT NULL,
  exercise_name TEXT NOT NULL,
  input_unit TEXT NOT NULL DEFAULT 'kg' CHECK (input_unit IN ('kg', 'lbs')),
  load_mode TEXT NOT NULL DEFAULT 'total_added' CHECK (load_mode IN ('total_added', 'per_side', 'pin_stack', 'bodyweight_assist', 'cardio')),
  include_start_weight BOOLEAN NOT NULL DEFAULT TRUE,
  sets JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_working_sets INTEGER NOT NULL DEFAULT 0,
  total_volume_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
  best_set_weight_kg NUMERIC(8, 2) NOT NULL DEFAULT 0,
  estimated_1rm_kg NUMERIC(8, 2) NOT NULL DEFAULT 0,
  duration_mins INTEGER NOT NULL DEFAULT 0,
  cardio_metrics JSONB,
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'voice', 'photo', 'fitbit', 'health_connect')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workout_logs_user_machine_date
  ON public.workout_logs(user_id, machine_id, logged_at DESC);
CREATE INDEX IF NOT EXISTS idx_workout_logs_user_date
  ON public.workout_logs(user_id, logged_at DESC);

ALTER TABLE public.workout_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workout_logs_own_all" ON public.workout_logs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4. BCI SCANS (ACCUNIQ BC380)
CREATE TABLE IF NOT EXISTS public.bci_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scan_date DATE NOT NULL,
  machine_model TEXT NOT NULL DEFAULT 'ACCUNIQ BC380',
  scanned_height_cm NUMERIC(6, 2),
  weight_kg NUMERIC(6, 2) NOT NULL,
  smm_kg NUMERIC(6, 2) NOT NULL,
  body_fat_mass_kg NUMERIC(6, 2) NOT NULL,
  pbf_percent NUMERIC(5, 2) NOT NULL,
  fat_free_mass_kg NUMERIC(6, 2),
  total_body_water_l NUMERIC(6, 2),
  protein_kg NUMERIC(5, 2),
  minerals_kg NUMERIC(5, 2),
  visceral_fat_level NUMERIC(5, 2),
  visceral_fat_area_cm2 NUMERIC(6, 2),
  visceral_fat_mass_kg NUMERIC(6, 2),
  abdominal_circ_cm NUMERIC(6, 2),
  whr NUMERIC(4, 2),
  ecw_ratio NUMERIC(5, 3),
  scan_bmi NUMERIC(5, 2),
  adjusted_bmi NUMERIC(5, 2),
  scan_bmr INTEGER,
  adjusted_bmr INTEGER,
  total_score NUMERIC(5, 1),
  bio_age INTEGER,
  segmental_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bci_scans_user_date ON public.bci_scans(user_id, scan_date DESC);

ALTER TABLE public.bci_scans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bci_scans_own_all" ON public.bci_scans
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 5. MEAL LOGS
CREATE TABLE IF NOT EXISTS public.meal_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  meal_slot TEXT NOT NULL DEFAULT 'lunch' CHECK (meal_slot IN ('breakfast', 'lunch', 'snack', 'dinner', 'pre_workout', 'post_workout')),
  photo_url TEXT,
  voice_transcript TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  oil_level TEXT NOT NULL DEFAULT 'low' CHECK (oil_level IN ('none', 'low', 'medium', 'high')),
  oil_tsp NUMERIC(4, 2) NOT NULL DEFAULT 0.5,
  total_calories INTEGER NOT NULL DEFAULT 0,
  total_protein_g NUMERIC(6, 1) NOT NULL DEFAULT 0,
  total_carbs_g NUMERIC(6, 1) NOT NULL DEFAULT 0,
  total_fat_g NUMERIC(6, 1) NOT NULL DEFAULT 0,
  ai_confidence TEXT NOT NULL DEFAULT 'high' CHECK (ai_confidence IN ('high', 'medium', 'low')),
  user_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meal_logs_user_date ON public.meal_logs(user_id, logged_at DESC);

ALTER TABLE public.meal_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "meal_logs_own_all" ON public.meal_logs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 6. DAILY METRICS
CREATE TABLE IF NOT EXISTS public.daily_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  metric_date DATE NOT NULL,
  morning_weight_kg NUMERIC(6, 2),
  water_liters NUMERIC(4, 2) NOT NULL DEFAULT 0,
  steps INTEGER NOT NULL DEFAULT 0,
  sleep_hours NUMERIC(4, 2),
  resting_hr INTEGER,
  active_calories INTEGER NOT NULL DEFAULT 0,
  creatine_taken BOOLEAN NOT NULL DEFAULT FALSE,
  fitbit_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, metric_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_metrics_user_date ON public.daily_metrics(user_id, metric_date DESC);

ALTER TABLE public.daily_metrics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "daily_metrics_own_all" ON public.daily_metrics
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 7. USER COACH MEMORY
CREATE TABLE IF NOT EXISTS public.user_coach_memory (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  habit_summary TEXT NOT NULL DEFAULT '',
  estimated_real_tdee INTEGER,
  last_calorie_adjustment_at TIMESTAMPTZ,
  daily_ai_calls_count INTEGER NOT NULL DEFAULT 0,
  daily_ai_calls_date DATE NOT NULL DEFAULT CURRENT_DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_user_coach_memory_updated_at
  BEFORE UPDATE ON public.user_coach_memory
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_coach_memory ENABLE ROW LEVEL SECURITY;

CREATE POLICY "coach_memory_select_own" ON public.user_coach_memory
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "coach_memory_insert_own" ON public.user_coach_memory
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "coach_memory_update_own" ON public.user_coach_memory
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 8. FITBIT TOKENS (Strictly locked to backend service role; ZERO client policies)
CREATE TABLE IF NOT EXISTS public.fitbit_tokens (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  fitbit_user_id TEXT NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_fitbit_tokens_updated_at
  BEFORE UPDATE ON public.fitbit_tokens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.fitbit_tokens ENABLE ROW LEVEL SECURITY;
-- Intentionally NO client policies on fitbit_tokens: accessible only via Supabase service_role key.

-- 9. PRIVATE STORAGE BUCKETS
INSERT INTO storage.buckets (id, name, public)
VALUES ('meal-photos', 'meal-photos', FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('bci-scans', 'bci-scans', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "meal_photos_user_folder_all" ON storage.objects
  FOR ALL USING (
    bucket_id = 'meal-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'meal-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "bci_scans_user_folder_all" ON storage.objects
  FOR ALL USING (
    bucket_id = 'bci-scans'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'bci-scans'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
