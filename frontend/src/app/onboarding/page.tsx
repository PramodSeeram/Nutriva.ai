'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Dumbbell,
  HeartPulse,
  Ruler,
  UserCheck,
} from 'lucide-react';
import {
  ApiError,
  calculateNutritionPlan,
  getProfile,
  updateProfile,
} from '@/lib/api';
import { UnitTogglePill } from '@/components/UnitTogglePill';
import type {
  ActivityLevel,
  DietType,
  Gender,
  GoalType,
  MedicalFlags,
  NutritionPlan,
  PreferredLanguage,
  ProfileUpdatePayload,
  UiMode,
  WeightUnit,
} from '@/types/nutriva';

interface RoleTemplate {
  id: string;
  title: string;
  subtitle: string;
  values: Partial<ProfileUpdatePayload>;
}

const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    id: 'primary_lifter',
    title: 'Primary Lifter',
    subtitle: 'Pro Mode · kg plates · Fat loss + recomp',
    values: {
      ui_mode: 'pro',
      preferred_language: 'en',
      preferred_weight_unit: 'kg',
      goal_type: 'recomp',
      diet_type: 'non_veg',
      activity_level: 'moderate',
      daily_steps_target: 9000,
    },
  },
  {
    id: 'gym_friend',
    title: 'Gym Partner',
    subtitle: 'Pro Mode · Mixed lbs/kg · Strength',
    values: {
      ui_mode: 'pro',
      preferred_language: 'en',
      preferred_weight_unit: 'lbs',
      goal_type: 'muscle_gain',
      diet_type: 'non_veg',
      activity_level: 'active',
      daily_steps_target: 8500,
    },
  },
  {
    id: 'parents_simple',
    title: 'Parents Telugu Mode',
    subtitle: 'Simple Mode · పెద్ద అక్షరాలు · తెలుగు వాయిస్',
    values: {
      ui_mode: 'simple',
      preferred_language: 'te',
      preferred_weight_unit: 'kg',
      goal_type: 'wellness',
      diet_type: 'veg',
      activity_level: 'light',
      daily_steps_target: 6500,
    },
  },
];

const DEFAULT_MEDICAL: MedicalFlags = {
  diabetes: false,
  high_bp: false,
  thyroid: false,
  kidney_issue: false,
  joint_pain: false,
};

export default function OnboardingPage() {
  const router = useRouter();
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [uiMode, setUiMode] = useState<UiMode>('pro');
  const [language, setLanguage] = useState<PreferredLanguage>('en');
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [gender, setGender] = useState<Gender>('male');
  const [age, setAge] = useState(0);
  const [heightCm, setHeightCm] = useState(0);
  const [currentWeightKg, setCurrentWeightKg] = useState(0);
  const [targetWeightKg, setTargetWeightKg] = useState(0);
  const [goalDate, setGoalDate] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('recomp');
  const [dietType, setDietType] = useState<DietType>('non_veg');
  const [budgetInr, setBudgetInr] = useState(0);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate');
  const [stepsTarget, setStepsTarget] = useState(9000);
  const [medicalFlags, setMedicalFlags] = useState<MedicalFlags>(DEFAULT_MEDICAL);

  const [planPreview, setPlanPreview] = useState<NutritionPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    getProfile()
      .then((profile) => {
        if (!mounted) return;
        setFullName(profile.full_name || '');
        setUiMode(profile.ui_mode || 'pro');
        setLanguage(profile.preferred_language || 'en');
        setUnit(profile.preferred_weight_unit || 'kg');
        setGender(profile.gender || 'male');
        setAge(profile.onboarded_at ? profile.age : 0);
        setHeightCm(profile.onboarded_at ? profile.verified_height_cm : 0);
        setCurrentWeightKg(profile.onboarded_at ? profile.current_weight_kg : 0);
        setTargetWeightKg(profile.onboarded_at ? profile.target_weight_kg : 0);
        if (profile.goal_date) setGoalDate(profile.goal_date);
        setGoalType(profile.goal_type || 'recomp');
        setDietType(profile.diet_type || 'non_veg');
        setBudgetInr(profile.onboarded_at ? profile.monthly_budget_inr ?? 0 : 0);
        setActivityLevel(profile.activity_level || 'moderate');
        setStepsTarget(profile.daily_steps_target || 9000);
        setMedicalFlags(profile.medical_flags || DEFAULT_MEDICAL);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [router]);

  function applyTemplate(tpl: RoleTemplate) {
    setSelectedTemplate(tpl.id);
    const v = tpl.values;
    if (v.ui_mode) {
      setUiMode(v.ui_mode);
      document.documentElement.setAttribute('data-ui-mode', v.ui_mode);
    }
    if (v.preferred_language) setLanguage(v.preferred_language);
    if (v.preferred_weight_unit) setUnit(v.preferred_weight_unit);
    if (v.gender) setGender(v.gender);
    if (v.age) setAge(v.age);
    if (v.verified_height_cm) setHeightCm(v.verified_height_cm);
    if (v.current_weight_kg) setCurrentWeightKg(v.current_weight_kg);
    if (v.target_weight_kg) setTargetWeightKg(v.target_weight_kg);
    if (v.goal_type) setGoalType(v.goal_type);
    if (v.diet_type) setDietType(v.diet_type);
    if (v.monthly_budget_inr !== undefined) setBudgetInr(v.monthly_budget_inr);
    if (v.activity_level) setActivityLevel(v.activity_level);
    if (v.daily_steps_target) setStepsTarget(v.daily_steps_target);
  }

  function buildPayload(): ProfileUpdatePayload {
    return {
      full_name: fullName.trim(),
      ui_mode: uiMode,
      preferred_language: language,
      preferred_weight_unit: unit,
      gender,
      age,
      verified_height_cm: heightCm,
      current_weight_kg: currentWeightKg,
      target_weight_kg: targetWeightKg,
      goal_date: goalDate || null,
      goal_type: goalType,
      diet_type: dietType,
      // Optional field: omit when blank so the API's ₹1,000 minimum doesn't reject onboarding.
      monthly_budget_inr: budgetInr > 0 ? budgetInr : undefined,
      activity_level: activityLevel,
      daily_steps_target: stepsTarget,
      medical_flags: medicalFlags,
    };
  }

  function missingFieldsMessage(): string | null {
    const missing = [
      !fullName.trim() && 'name',
      !(age >= 12 && age <= 100) && 'age (12–100)',
      !(heightCm >= 100 && heightCm <= 230) && 'height in cm',
      !(currentWeightKg >= 30 && currentWeightKg <= 250) && 'current weight',
      !(targetWeightKg >= 30 && targetWeightKg <= 250) && 'target weight',
    ].filter(Boolean);
    return missing.length ? `Please enter your ${missing.join(', ')}.` : null;
  }

  async function handleCalculatePlan() {
    setError(missingFieldsMessage());
    if (missingFieldsMessage()) return;
    setSaving(true);
    try {
      const payload = buildPayload();
      await updateProfile(payload);
      const calculated = await calculateNutritionPlan(payload);
      setPlanPreview(calculated);
      document.documentElement.setAttribute('data-ui-mode', uiMode);
      window.localStorage.setItem('nutriva_ui_mode', uiMode);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : 'Failed to compute clinical nutrition targets.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleFinish() {
    setError(missingFieldsMessage());
    if (missingFieldsMessage()) return;
    setSaving(true);
    try {
      const payload = buildPayload();
      await updateProfile(payload);
      await calculateNutritionPlan(payload);
      document.documentElement.setAttribute('data-ui-mode', uiMode);
      window.localStorage.setItem('nutriva_ui_mode', uiMode);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Unable to save onboarding.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="bento-card p-6 w-full max-w-md space-y-3">
          <div className="h-6 w-40 rounded bg-elevated" />
          <div className="h-24 w-full rounded bg-elevated" />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-canvas px-4 py-6 pb-16">
      <div className="mx-auto max-w-md md:max-w-2xl space-y-5">
        <header className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-wider text-ink-muted">
            Profile calibration
          </p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-primary">
            Personalize your clinical targets
          </h1>
          <p className="text-sm text-ink-secondary">
            Pick how you'll use Nutriva, then enter your own measurements. Your verified height always overrides scanner readings.
          </p>
        </header>

        {/* Role Templates */}
        <section className="space-y-2" aria-label="Role templates">
          <h2 className="text-xs font-medium text-ink-muted">How will you use Nutriva?</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {ROLE_TEMPLATES.map((tpl) => {
              const active = selectedTemplate === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`btn-press bento-card p-3.5 text-left transition-colors ${
                    active ? 'border-accent-primary' : 'hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink-primary">
                      {tpl.title}
                    </span>
                    {active && (
                      <Check
                        className="w-4 h-4 text-accent-primary shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{tpl.subtitle}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Form Inputs */}
        <section className="bento-card p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ob-name" className="block text-xs text-ink-secondary mb-1">
                Full name
              </label>
              <input
                id="ob-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
              />
            </div>

            <div className="flex items-end justify-between gap-3">
              <div className="flex-1">
                <label htmlFor="ob-lang" className="block text-xs text-ink-secondary mb-1">
                  Language
                </label>
                <select
                  id="ob-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as PreferredLanguage)}
                  className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
                >
                  <option value="en">English</option>
                  <option value="te">తెలుగు (Telugu)</option>
                  <option value="tenglish">Tenglish</option>
                </select>
              </div>
              <div className="pb-0.5">
                <span className="block text-xs text-ink-secondary mb-1">Unit</span>
                <UnitTogglePill unit={unit} onChange={setUnit} size="md" />
              </div>
            </div>

            <div>
              <label htmlFor="ob-mode" className="block text-xs text-ink-secondary mb-1">
                Interface mode
              </label>
              <select
                id="ob-mode"
                value={uiMode}
                onChange={(e) => {
                  const next = e.target.value as UiMode;
                  setUiMode(next);
                  document.documentElement.setAttribute('data-ui-mode', next);
                }}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
              >
                <option value="pro">Pro Mode (Bento + Gym Logger)</option>
                <option value="simple">Simple Mode (Large Daylight Parents UI)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="ob-gender" className="block text-xs text-ink-secondary mb-1">
                  Gender
                </label>
                <select
                  id="ob-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as Gender)}
                  className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="ob-age" className="block text-xs text-ink-secondary mb-1">
                  Age
                </label>
                <input
                  id="ob-age"
                  type="number"
                  min={10}
                  max={110}
                  value={age || ''}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-subtle pt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="ob-height"
                className="flex items-center gap-1 text-xs text-ink-secondary mb-1"
              >
                <Ruler className="w-3.5 h-3.5 text-accent-primary" aria-hidden="true" />
                <span>Verified height (cm)</span>
              </label>
              <input
                id="ob-height"
                type="number"
                step="0.1"
                value={heightCm || ''}
                onChange={(e) => setHeightCm(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>

            <div>
              <label htmlFor="ob-weight" className="block text-xs text-ink-secondary mb-1">
                Current weight (kg)
              </label>
              <input
                id="ob-weight"
                type="number"
                step="0.1"
                value={currentWeightKg || ''}
                onChange={(e) => setCurrentWeightKg(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>

            <div>
              <label htmlFor="ob-target" className="block text-xs text-ink-secondary mb-1">
                Target weight (kg)
              </label>
              <input
                id="ob-target"
                type="number"
                step="0.1"
                value={targetWeightKg || ''}
                onChange={(e) => setTargetWeightKg(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>

            <div>
              <label htmlFor="ob-date" className="block text-xs text-ink-secondary mb-1">
                Goal date
              </label>
              <input
                id="ob-date"
                type="date"
                value={goalDate}
                onChange={(e) => setGoalDate(e.target.value)}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ob-goal" className="block text-xs text-ink-secondary mb-1">
                Goal type
              </label>
              <select
                id="ob-goal"
                value={goalType}
                onChange={(e) => setGoalType(e.target.value as GoalType)}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
              >
                <option value="recomp">Body Recomposition</option>
                <option value="fat_loss">Fat Loss</option>
                <option value="muscle_gain">Lean Muscle Gain</option>
                <option value="maintenance">Maintenance</option>
                <option value="wellness">Daily Wellness</option>
              </select>
            </div>

            <div>
              <label htmlFor="ob-diet" className="block text-xs text-ink-secondary mb-1">
                Diet preference
              </label>
              <select
                id="ob-diet"
                value={dietType}
                onChange={(e) => setDietType(e.target.value as DietType)}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 text-ink-primary"
              >
                <option value="non_veg">Non-Vegetarian</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="veg">Vegetarian</option>
              </select>
            </div>

            <div>
              <label htmlFor="ob-budget" className="block text-xs text-ink-secondary mb-1">
                Monthly food budget (₹)
              </label>
              <input
                id="ob-budget"
                type="number"
                step="500"
                min={0}
                value={budgetInr || ''}
                onChange={(e) => setBudgetInr(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated px-3 font-mono tabular-nums text-ink-primary"
              />
            </div>
          </div>
        </section>

        {/* Medical Flags */}
        <section className="bento-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <HeartPulse className="w-4 h-4 text-accent-coral" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink-primary">
              Clinical safety guardrails
            </h2>
          </div>
          <p className="text-xs text-ink-muted">
            Deterministic protein caps, low-GI meal ordering, sodium warnings, and joint-safe workout swaps apply automatically.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                ['diabetes', 'Diabetes / Blood Sugar'],
                ['high_bp', 'High Blood Pressure'],
                ['thyroid', 'Thyroid'],
                ['kidney_issue', 'Kidney Condition (caps protein & disables creatine)'],
                ['joint_pain', 'Knee / Back / Joint Pain (swaps axial loads)'],
              ] as [keyof MedicalFlags, string][]
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-3 rounded-md border border-subtle bg-elevated px-3.5 py-3 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={medicalFlags[key]}
                  onChange={(e) =>
                    setMedicalFlags((prev) => ({
                      ...prev,
                      [key]: e.target.checked,
                    }))
                  }
                  className="h-5 w-5 accent-[var(--accent-primary)]"
                />
                <span className="text-sm text-ink-primary">{label}</span>
              </label>
            ))}
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="bento-card border-accent-danger p-4 flex items-start gap-2.5 text-sm text-accent-danger"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Plan Preview */}
        {planPreview && (
          <section className="bento-card volt-rim-olive p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-accent-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-ink-primary">
                  Calculated clinical plan
                </h2>
              </div>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                Height {planPreview.calculated_with_verified_height_cm} cm · BMI {planPreview.true_bmi}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bento-pill p-3">
                <p className="text-[11px] text-ink-muted">Calories</p>
                <p className="font-display text-2xl font-semibold tabular-nums text-accent-primary">
                  {planPreview.daily_calorie_target}
                </p>
              </div>
              <div className="bento-pill p-3">
                <p className="text-[11px] text-ink-muted">Protein</p>
                <p className="font-display text-2xl font-semibold tabular-nums text-accent-success">
                  {planPreview.daily_protein_target_g}g
                </p>
              </div>
              <div className="bento-pill p-3">
                <p className="text-[11px] text-ink-muted">Carbs</p>
                <p className="font-display text-2xl font-semibold tabular-nums text-accent-voice">
                  {planPreview.daily_carbs_target_g}g
                </p>
              </div>
              <div className="bento-pill p-3">
                <p className="text-[11px] text-ink-muted">Fat</p>
                <p className="font-display text-2xl font-semibold tabular-nums text-accent-warning">
                  {planPreview.daily_fat_target_g}g
                </p>
              </div>
            </div>

            {planPreview.medical_directives?.length > 0 && (
              <ul className="space-y-1 text-xs text-ink-secondary">
                {planPreview.medical_directives.map((dir, i) => (
                  <li key={i}>• {dir}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={handleCalculatePlan}
            className="btn-press flex-1 min-h-[48px] rounded-md border border-subtle bg-elevated px-4 font-medium text-sm text-ink-primary flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Dumbbell className="w-4 h-4 text-accent-primary" aria-hidden="true" />
            <span>{saving ? 'Calculating…' : 'Preview Clinical Plan'}</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleFinish}
            className="btn-press flex-1 min-h-[48px] rounded-md bg-accent-primary px-4 font-semibold text-sm text-accent-onPrimary flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <span>{saving ? 'Saving…' : 'Save & Open Dashboard'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </main>
  );
}
