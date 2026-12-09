'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { speakReplyText, VoiceRecorderButton } from '@/components/VoiceRecorderButton';
import { BottomNav } from '@/components/BottomNav';
import {
  confirmVoiceAction,
  getDailyMetrics,
  getProfile,
  getTodayMeals,
  listWorkoutSessions,
  voiceChat,
} from '@/lib/api';
import type {
  AiQuotaInfo,
  DailyMetric,
  PreferredLanguage,
  Profile,
  VoicePendingAction,
  WorkoutLog,
} from '@/types/nutriva';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: PreferredLanguage;
  audioBase64?: string | null;
  audioMimeType?: string | null;
  pendingAction?: VoicePendingAction | null;
  actionConfirmed?: boolean;
  guardrailNotes?: string[];
}

const LANGUAGE_TABS: { value: PreferredLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'te', label: 'తెలుగు' },
  { value: 'tenglish', label: 'Tenglish' },
];

const QUICK_PROMPTS: Record<PreferredLanguage, string[]> = {
  en: [
    'How many calories and protein do I have left today?',
    'Log 2 boiled eggs and 1 cup of curd for snack',
    'V-Squat 3 sets of 10 with 90 lbs',
  ],
  te: [
    'ఈరోజు నాకు ఇంకా ఎంత ప్రోటీన్ అవసరం?',
    'నేను మధ్యాహ్నం 2 రొట్టెలు, పప్పు, పెరుగు తిన్నాను',
    'ఈరోజు నా షుగర్ మరియు బిపి జాగ్రత్తలు చెప్పండి',
  ],
  tenglish: [
    'Today lunch lo 200g chicken breast + 150g rice tinna, macros cheppu',
    'Inka enni calories remaining unnayi today?',
    'Shoulder press 3 sets of 10 reps 35 lbs per side log cheyyi',
  ],
};

export default function CoachPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [language, setLanguage] = useState<PreferredLanguage>('en');
  const [todayMetric, setTodayMetric] = useState<DailyMetric | null>(null);
  const [mealTotals, setMealTotals] = useState<{
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }>({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const [recentSessions, setRecentSessions] = useState<WorkoutLog[]>([]);
  const [quota, setQuota] = useState<AiQuotaInfo | null>(null);

  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingTurnId, setConfirmingTurnId] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadContext = useCallback(async () => {
    try {
      const [prof, mealsRes, metricsRes, sessionsRes] = await Promise.all([
        getProfile().catch(() => null),
        getTodayMeals().catch(() => null),
        getDailyMetrics(7).catch(() => null),
        listWorkoutSessions(5).catch(() => []),
      ]);

      if (prof) {
        setProfile(prof);
        setLanguage(prof.preferred_language || 'en');
        if (
          typeof prof.daily_ai_calls_count === 'number' &&
          typeof prof.daily_ai_calls_limit === 'number'
        ) {
          setQuota({
            used: prof.daily_ai_calls_count,
            limit: prof.daily_ai_calls_limit,
            remaining: Math.max(0, prof.daily_ai_calls_limit - prof.daily_ai_calls_count),
          });
        }
      }
      if (mealsRes?.totals) {
        setMealTotals(mealsRes.totals);
      }
      if (metricsRes?.today) {
        setTodayMetric(metricsRes.today);
      }
      const sessList = Array.isArray(sessionsRes)
        ? sessionsRes
        : (sessionsRes as unknown as { sessions?: WorkoutLog[] })?.sessions || [];
      setRecentSessions(sessList);
    } catch {
      // Context strip degrades cleanly if unauthenticated
    }
  }, []);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    setInputText('');
    const userTurnId = `u-${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      { id: userTurnId, role: 'user', text: trimmed, language },
    ]);

    setSending(true);
    try {
      const res = await voiceChat({
        message: trimmed,
        language,
        include_tts: true,
      });

      if (res.ai_quota) {
        setQuota(res.ai_quota);
      }

      const assistantTurn: ChatTurn = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.reply_text,
        language: res.language || language,
        audioBase64: res.audio_base64,
        audioMimeType: res.audio_mime_type,
        pendingAction: res.pending_action || null,
        actionConfirmed: false,
        guardrailNotes: res.guardrail_notes || [],
      };
      setTurns((prev) => [...prev, assistantTurn]);

      if (autoSpeak) {
        speakReplyText({
          text: res.reply_text,
          language: res.language || language,
          audioBase64: res.audio_base64,
          audioMimeType: res.audio_mime_type,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI Coach.');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmPendingAction = async (turn: ChatTurn) => {
    if (!turn.pendingAction || confirmingTurnId) return;
    setConfirmingTurnId(turn.id);
    setErrorMsg(null);
    try {
      const res = await confirmVoiceAction({
        action_type: turn.pendingAction.action_type,
        payload: turn.pendingAction.payload,
      });
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id ? { ...t, actionConfirmed: true } : t
        )
      );
      setTurns((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'assistant',
          text: res.message || 'Confirmed and saved to your daily log.',
          language,
        },
      ]);
      await loadContext();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to confirm action.');
    } finally {
      setConfirmingTurnId(null);
    }
  };

  const isSimple = profile?.ui_mode === 'simple';
  const calRemaining = profile
    ? Math.max(0, Math.round(profile.daily_calorie_target - mealTotals.calories))
    : null;
  const proteinRemaining = profile
    ? Math.max(0, Math.round(profile.daily_protein_target_g - mealTotals.protein_g))
    : null;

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
              Bilingual Health Coach
            </h1>
            <p className="text-xs text-ink-muted">
              English · తెలుగు · Tenglish voice &amp; chat logging
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {quota ? (
            <span
              title="Daily AI coach call quota"
              className="rounded-full border border-subtle bg-surface px-3 py-1 font-mono text-xs tabular-nums text-ink-secondary"
            >
              AI {quota.used}/{quota.limit}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => setAutoSpeak((v) => !v)}
            aria-pressed={autoSpeak}
            aria-label={autoSpeak ? 'Mute spoken replies' : 'Enable spoken replies'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-subtle bg-surface text-ink-secondary"
          >
            {autoSpeak ? (
              <Volume2 className="h-4 w-4 text-accent-voice" strokeWidth={1.75} />
            ) : (
              <VolumeX className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </header>

      {/* Language Selector */}
      <div
        role="tablist"
        aria-label="Coach language"
        className="mt-4 grid grid-cols-3 gap-1.5 rounded-2xl border border-subtle bg-surface p-1"
      >
        {LANGUAGE_TABS.map((tab) => {
          const active = language === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setLanguage(tab.value)}
              className={`min-h-[40px] rounded-xl text-sm font-semibold transition-colors duration-150 ${
                active
                  ? 'bg-accent-primary text-accent-onPrimary'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Live Daily Macro & Workout Context Strip */}
      <section aria-label="Today's live nutrition and workout context" className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="bento-card p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
            <Flame className="h-3.5 w-3.5 text-accent-primary" aria-hidden="true" />
            <span>Calories</span>
          </div>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-ink-primary">
            {Math.round(mealTotals.calories)}
            {profile ? ` / ${profile.daily_calorie_target}` : ' kcal'}
          </p>
          {calRemaining !== null ? (
            <p className="font-mono text-[11px] tabular-nums text-ink-muted">
              {calRemaining} kcal left
            </p>
          ) : null}
        </div>

        <div className="bento-card p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-accent-success" aria-hidden="true" />
            <span>Protein</span>
          </div>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-ink-primary">
            {Math.round(mealTotals.protein_g)}g
            {profile ? ` / ${profile.daily_protein_target_g}g` : ''}
          </p>
          {proteinRemaining !== null ? (
            <p className="font-mono text-[11px] tabular-nums text-ink-muted">
              {proteinRemaining}g left
            </p>
          ) : null}
        </div>

        <div className="bento-card p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
            <Footprints className="h-3.5 w-3.5 text-accent-coral" aria-hidden="true" />
            <span>Steps &amp; Water</span>
          </div>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-ink-primary">
            {(todayMetric?.steps ?? 0).toLocaleString('en-IN')}
          </p>
          <p className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-ink-muted">
            <Droplets className="h-3 w-3 text-accent-voice" aria-hidden="true" />
            {(todayMetric?.water_liters ?? 0).toFixed(1)} L
          </p>
        </div>

        <div className="bento-card p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
            <Dumbbell className="h-3.5 w-3.5 text-accent-primary" aria-hidden="true" />
            <span>Recent Lift</span>
          </div>
          <p className="mt-1 text-xs font-semibold text-ink-primary truncate">
            {recentSessions[0]?.exercise_name || 'No session today'}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-ink-muted">
            {recentSessions[0]
              ? `${recentSessions[0].total_working_sets} working sets`
              : 'Tap Active to log'}
          </p>
        </div>
      </section>

      {/* Clinical Medication Rule Notice */}
      <p className="mt-3 px-1 text-[11px] text-ink-muted">
        Nutriva.ai coaches food, habits, and movement only—never start, stop, or alter prescribed medications.
      </p>

      {/* Voice Recorder Control */}
      <section className="mt-3 bento-card bento-squircle p-4">
        <VoiceRecorderButton
          language={language}
          size={isSimple ? 'hero' : 'md'}
          disabled={sending}
          onTranscript={(t) => sendMessage(t)}
          onError={(msg) => setErrorMsg(msg)}
        />

        {/* Quick Prompts */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_PROMPTS[language].map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(prompt)}
              className="rounded-xl border border-subtle bg-elevated px-3 py-1.5 text-left text-xs text-ink-secondary hover:text-ink-primary hover:border-accent-primary/50 active:scale-[0.98]"
            >
              {prompt}
            </button>
          ))}
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-accent-danger/40 bg-accent-danger/15 p-3 text-xs text-ink-primary"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Conversation Feed */}
      <section aria-label="Coach conversation" className="mt-4 space-y-3">
        {turns.length === 0 ? (
          <div className="bento-card p-6 text-center">
            <Bot className="mx-auto h-7 w-7 text-accent-voice" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-ink-primary">
              {language === 'te'
                ? 'తెలుగులో లేదా ఇంగ్లీష్‌లో మాట్లాడండి'
                : 'Ask about your macros, Telugu meal swaps, or log a lift by voice'}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Spoken meal or workout logs generate a 1-tap confirmation card before saving.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className={`bento-card p-4 ${
                turn.role === 'user'
                  ? 'ml-6 border-accent-primary/30 bg-elevated/80'
                  : 'mr-2 bg-surface'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-ink-muted">
                  {turn.role === 'user' ? 'You' : 'Nutriva Coach'}
                </span>
                {turn.role === 'assistant' ? (
                  <button
                    type="button"
                    onClick={() =>
                      speakReplyText({
                        text: turn.text,
                        language: turn.language,
                        audioBase64: turn.audioBase64,
                        audioMimeType: turn.audioMimeType,
                      })
                    }
                    aria-label="Replay voice reply"
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-ink-muted hover:text-ink-primary"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Listen
                  </button>
                ) : null}
              </div>

              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink-primary">
                {turn.text}
              </p>

              {/* Guardrail Notes */}
              {turn.guardrailNotes && turn.guardrailNotes.length > 0 ? (
                <div className="mt-2.5 rounded-xl border border-accent-warning/30 bg-accent-warning/10 p-2.5 text-xs text-ink-secondary">
                  {turn.guardrailNotes.map((note, idx) => (
                    <p key={idx}>{note}</p>
                  ))}
                </div>
              ) : null}

              {/* 1-Tap Confirmation Card for Spoken Meal or Workout */}
              {turn.pendingAction && turn.pendingAction.action_type !== 'none' ? (
                <div className="mt-3 rounded-xl border border-accent-primary/40 bg-elevated p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-accent-primary">
                        Confirm {turn.pendingAction.action_type.replace(/_/g, ' ')}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-ink-primary">
                        {turn.pendingAction.summary}
                      </p>
                    </div>
                    {turn.actionConfirmed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent-success/20 px-3 py-1 text-xs font-semibold text-accent-success">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Logged
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={confirmingTurnId === turn.id}
                        onClick={() => handleConfirmPendingAction(turn)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent-primary px-3.5 text-xs font-semibold text-accent-onPrimary active:scale-[0.97]"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                        {confirmingTurnId === turn.id ? 'Saving…' : 'Confirm & Save'}
                      </button>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          ))
        )}
      </section>

      {/* Text Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(inputText);
        }}
        className="mt-4 flex items-center gap-2"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={
            language === 'te'
              ? 'ఇక్కడ టైప్ చేయండి…'
              : 'Ask your coach or type a meal/set…'
          }
          aria-label="Message AI Coach"
          className="h-12 flex-1 rounded-2xl border border-subtle bg-surface px-4 text-base text-ink-primary placeholder:text-ink-muted"
        />
        <button
          type="submit"
          disabled={sending || !inputText.trim()}
          aria-label="Send message"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-primary text-accent-onPrimary disabled:opacity-50 active:scale-[0.96]"
        >
          <Send className="h-4 w-4" strokeWidth={2} />
        </button>
      </form>
      <BottomNav mode={profile?.ui_mode || 'pro'} language={language} />
    </main>
  );
}
