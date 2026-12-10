'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Droplets,
  Footprints,
  HeartPulse,
  Mic,
  Volume2,
} from 'lucide-react';
import { SimpleActivityCard } from '@/components/SimpleActivityCard';
import type {
  CoachNudge,
  DailyMetricsSummary,
  GymMachine,
  MealLog,
  Profile,
  WorkoutPlan,
} from '@/types/nutriva';

interface SimpleDashboardProps {
  profile: Profile;
  dailySummary: DailyMetricsSummary;
  todayMeals: MealLog[];
  nudges: CoachNudge[];
  activePlan: WorkoutPlan | null;
  machines: GymMachine[];
  onAddWater: (deltaLiters: number) => Promise<void>;
  onLogSteps: (steps: number) => Promise<void>;
}

export function SimpleDashboard({
  profile,
  dailySummary,
  todayMeals,
  nudges,
  activePlan,
  machines,
  onAddWater,
  onLogSteps,
}: SimpleDashboardProps) {
  const isTelugu = profile.preferred_language === 'te';
  const today = dailySummary.today;
  const [speaking, setSpeaking] = useState(false);

  const summaryText = isTelugu
    ? `నమస్కారం ${profile.full_name || ''}. ఈరోజు మీరు ${todayMeals.length} భోజనాలు నమోదు చేశారు. నీళ్ళు ${(today.water_liters || 0).toFixed(1)} లీటర్లు తాగారు, అడుగులు ${today.steps || 0} వేశారు.`
    : `Hello ${profile.full_name || ''}. Today you logged ${todayMeals.length} meals, drank ${(today.water_liters || 0).toFixed(1)} liters of water, and walked ${today.steps || 0} steps.`;

  function handleSpeakSummary() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(summaryText);
    utterance.lang = isTelugu ? 'te-IN' : 'en-IN';
    utterance.rate = 0.92;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  const stepsGoal = Math.max(1, profile.daily_steps_target || 6500);
  const stepsPct = Math.min(100, Math.round(((today.steps || 0) / stepsGoal) * 100));

  return (
    <div className="mx-auto max-w-md px-4 pt-5 safe-bottom-nav space-y-5">
      {/* Header + Audio Summary */}
      <header className="bento-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink-muted">
              {isTelugu ? 'ఈరోజు ఆరోగ్య సమాచారం' : 'Today’s health summary'}
            </p>
            <h1 className="text-2xl font-semibold text-ink-primary mt-0.5">
              {profile.full_name || (isTelugu ? 'కుటుంబ సభ్యులు' : 'Family Member')}
            </h1>
          </div>
          <button
            type="button"
            onClick={handleSpeakSummary}
            className="btn-press min-h-[48px] rounded-full bg-accent-voice px-4 text-white font-semibold text-sm flex items-center gap-2 shrink-0"
          >
            <Volume2 className="w-5 h-5" aria-hidden="true" />
            <span>{speaking ? (isTelugu ? 'చదువుతోంది…' : 'Speaking') : isTelugu ? 'వినండి' : 'Listen'}</span>
          </button>
        </div>
        <p className="text-base text-ink-secondary leading-relaxed">{summaryText}</p>
      </header>

      {/* 2 Hero 64px+ Action Buttons */}
      <section aria-label="Main actions" className="grid grid-cols-1 gap-3.5">
        <Link
          href="/log/meal"
          className="btn-press min-h-[72px] rounded-[20px] bg-accent-primary text-accent-onPrimary px-5 py-4 flex items-center justify-between shadow-sm"
        >
          <div className="flex items-center gap-3.5">
            <Camera className="w-7 h-7 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-lg font-semibold leading-snug">
                {isTelugu ? 'భోజనం ఫోటో తీయండి' : 'Snap Meal Photo'}
              </p>
              <p className="text-sm opacity-90">
                {isTelugu ? 'మీ ప్లేట్ లేదా ఆహారం నమోదు చేయండి' : 'Log breakfast, lunch, or dinner'}
              </p>
            </div>
          </div>
        </Link>

        <Link
          href="/coach"
          className="btn-press min-h-[72px] rounded-[20px] bg-accent-voice text-white px-5 py-4 flex items-center justify-between shadow-sm"
        >
          <div className="flex items-center gap-3.5">
            <Mic className="w-7 h-7 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-lg font-semibold leading-snug">
                {isTelugu ? 'నొక్కి మాట్లాడండి (కోచ్)' : 'Hold to Speak (Coach)'}
              </p>
              <p className="text-sm opacity-90">
                {isTelugu ? 'తెలుగులో ఆహారం మరియు నడక సలహా' : 'Ask about meals, walking & habits'}
              </p>
            </div>
          </div>
        </Link>
      </section>

      <SimpleActivityCard activePlan={activePlan} machines={machines} isTelugu={isTelugu} />

      {/* Simple Habit Rings & Quick Buttons */}
      <section className="grid grid-cols-1 gap-3.5">
        {/* Water Card */}
        <article className="bento-card p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-accent-voice">
              <Droplets className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-semibold text-ink-primary">
                {isTelugu ? 'నీళ్ళు' : 'Water'}
              </p>
              <p className="font-mono text-lg tabular-nums text-ink-secondary">
                {(today.water_liters || 0).toFixed(2)} L
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onAddWater(0.25)}
            className="btn-press min-h-[52px] rounded-md bg-elevated border border-subtle px-4 font-semibold text-base text-ink-primary"
          >
            {isTelugu ? '+1 గ్లాసు' : '+1 Glass'}
          </button>
        </article>

        {/* Steps Card */}
        <article className="bento-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-accent-primary">
                <Footprints className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-base font-semibold text-ink-primary">
                  {isTelugu ? 'రోజువారీ నడక' : 'Daily Walk'}
                </p>
                <p className="font-mono text-lg tabular-nums text-ink-secondary">
                  {(today.steps || 0).toLocaleString('en-IN')} / {stepsGoal.toLocaleString('en-IN')}
                </p>
              </div>
            </div>
            <button
              type="button"
              // ~100 steps/min is a typical walking cadence, so 15 min ≈ 1,500 steps.
              onClick={() => onLogSteps((today.steps || 0) + 1500)}
              className="btn-press min-h-[52px] rounded-md bg-elevated border border-subtle px-4 font-semibold text-base text-ink-primary"
            >
              {isTelugu ? '+15 ని. నడక' : '+15m Walk'}
            </button>
          </div>
          <div className="h-3 w-full rounded-full bg-elevated overflow-hidden">
            <div
              className="h-full rounded-full bg-accent-primary"
              style={{ width: `${stepsPct}%` }}
            />
          </div>
        </article>

        {/* Meals Count Card */}
        <article className="bento-card p-5 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-accent-success">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-semibold text-ink-primary">
                {isTelugu ? 'ఈరోజు భోజనాలు' : 'Meals logged today'}
              </p>
              <p className="text-base text-ink-secondary tabular-nums">
                {todayMeals.length} {isTelugu ? 'నమోదు అయ్యాయి' : 'confirmed'}
              </p>
            </div>
          </div>
        </article>
      </section>

      {/* Nudges & Universal Safety Reminder */}
      {nudges.length > 0 && (
        <section className="bento-card p-5 space-y-2">
          <p className="text-sm font-semibold text-ink-primary">
            {isTelugu ? 'సూచనలు' : 'Coach reminders'}
          </p>
          {nudges.slice(0, 2).map((n, i) => (
            <p key={i} className="text-base text-ink-secondary">
              • {n.message}
            </p>
          ))}
        </section>
      )}

      <footer className="bento-card p-4 flex items-start gap-3 text-sm text-ink-secondary">
        <HeartPulse className="w-5 h-5 text-accent-danger shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          {isTelugu
            ? 'సూచన: Nutriva.ai ఆహారం, నీళ్ళు మరియు నడక గురించి మాత్రమే సూచిస్తుంది. డాక్టర్ రాసిన మందులను మార్చకండి.'
            : 'Safety note: Nutriva.ai guides food, hydration, and movement only. Never start, stop, or change prescribed medications.'}
        </p>
      </footer>
    </div>
  );
}
