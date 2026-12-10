'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  Mic,
  Minus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  ApiError,
  analyzeMeal,
  confirmMeal,
  getProfile,
  getTodayMeals,
  listFoods,
} from '@/lib/api';
import { compressImageToDataUrl } from '@/lib/imageCompress';
import { BottomNav } from '@/components/BottomNav';
import { OilConfirmSheet } from '@/components/OilConfirmSheet';
import type {
  FoodItem,
  MealAnalysisResponse,
  MealLog,
  MealSlot,
  OilLevel,
  Profile,
} from '@/types/nutriva';

const SLOTS: { id: MealSlot; label: string; labelTe: string }[] = [
  { id: 'breakfast', label: 'Breakfast', labelTe: 'టిఫిన్' },
  { id: 'lunch', label: 'Lunch', labelTe: 'మధ్యాహ్న భోజనం' },
  { id: 'snack', label: 'Snack', labelTe: 'స్నాక్' },
  { id: 'dinner', label: 'Dinner', labelTe: 'రాత్రి భోజనం' },
];

export default function LogMealPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mealSlot, setMealSlot] = useState<MealSlot>('lunch');
  const [description, setDescription] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | undefined>(undefined);
  const [foodQuery, setFoodQuery] = useState('');
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [selectedFoods, setSelectedFoods] = useState<FoodItem[]>([]);
  const [todayMeals, setTodayMeals] = useState<MealLog[]>([]);
  const [analysis, setAnalysis] = useState<MealAnalysisResponse | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [prof, foodList, todayRes] = await Promise.all([
        getProfile(),
        listFoods(''),
        getTodayMeals(),
      ]);
      setProfile(prof);
      setFoods(foodList.slice(0, 12));
      setTodayMeals(todayRes.meals);
      document.documentElement.setAttribute(
        'data-ui-mode',
        prof.ui_mode === 'simple' ? 'simple' : 'pro'
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
      }
    }
  }, [router]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    const timer = setTimeout(() => {
      listFoods(foodQuery.trim())
        .then((res) => setFoods(res.slice(0, 12)))
        .catch(() => undefined);
    }, 180);
    return () => clearTimeout(timer);
  }, [foodQuery]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 1024, 0.82);
      setPhotoPreview(compressed.dataUrl);
      setImageBase64(compressed.base64);
    } catch {
      setError('Could not process the selected image.');
    }
  }

  function handleVoiceDictation() {
    if (typeof window === 'undefined') return;
    interface BrowserSpeechEvent {
      results?: { [index: number]: { [index: number]: { transcript?: string } } };
    }
    interface BrowserSpeechRecognition {
      lang: string;
      interimResults: boolean;
      onstart: (() => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      onresult: ((evt: BrowserSpeechEvent) => void) | null;
      start: () => void;
    }
    type SpeechRecCtor = new () => BrowserSpeechRecognition;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Browser speech dictation is not supported here. Type your meal instead.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = profile?.preferred_language === 'te' ? 'te-IN' : 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => setDictating(true);
    rec.onend = () => setDictating(false);
    rec.onerror = () => setDictating(false);
    rec.onresult = (evt) => {
      const text = evt.results?.[0]?.[0]?.transcript || '';
      if (text) {
        setDescription((prev) => (prev ? `${prev}, ${text}` : text));
      }
    };
    rec.start();
  }

  function addFoodItem(food: FoodItem) {
    setSelectedFoods((prev) => {
      const existing = prev.find((p) => p.id === food.id);
      if (existing) {
        return prev.map((p) =>
          p.id === food.id ? { ...p, quantity: (p.quantity || 1) + 1 } : p
        );
      }
      return [...prev, { ...food, quantity: 1 }];
    });
  }

  function adjustQty(id: string, delta: number) {
    setSelectedFoods((prev) =>
      prev
        .map((p) =>
          p.id === id ? { ...p, quantity: Number(((p.quantity || 1) + delta).toFixed(1)) } : p
        )
        .filter((p) => (p.quantity || 0) > 0)
    );
  }

  async function handleAnalyze() {
    setError(null);
    setToast(null);
    if (!description.trim() && !imageBase64 && selectedFoods.length === 0) {
      setError('Add a photo, describe your meal, or select an IFCT food item below.');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await analyzeMeal({
        meal_slot: mealSlot,
        description: description.trim() || undefined,
        image_base64: imageBase64,
        selected_items: selectedFoods.length > 0 ? selectedFoods : undefined,
      });
      setAnalysis(res);
      setSheetOpen(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : 'Failed to analyze meal. You can select IFCT foods manually below.'
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleConfirmSave(payload: {
    oil_level: OilLevel;
    oil_tsp: number;
    portion_multiplier: number;
    items: FoodItem[];
  }) {
    setConfirming(true);
    setError(null);
    try {
      await confirmMeal({
        meal_slot: mealSlot,
        items: payload.items,
        oil_level: payload.oil_level,
        oil_tsp: payload.oil_tsp,
        portion_multiplier: payload.portion_multiplier,
        voice_transcript: description.trim() || null,
        ai_confidence: analysis?.ai_confidence || 'high',
      });
      setSheetOpen(false);
      setAnalysis(null);
      setDescription('');
      setPhotoPreview(null);
      setImageBase64(undefined);
      setSelectedFoods([]);
      setToast('Meal confirmed and saved.');
      const refreshed = await getTodayMeals();
      setTodayMeals(refreshed.meals);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to save meal.');
    } finally {
      setConfirming(false);
    }
  }

  const isSimple = profile?.ui_mode === 'simple';
  const isTe = profile?.preferred_language === 'te';

  return (
    <main className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-md md:max-w-2xl px-4 pt-5 safe-bottom-nav space-y-4">
        <header className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-wider text-ink-muted">
            NIN / IFCT Hyderabad nutrition
          </p>
          <h1 className="font-display text-3xl font-semibold text-ink-primary">
            {isSimple && isTe ? 'భోజనం నమోదు చేయండి' : 'Log meal'}
          </h1>
        </header>

        {/* Slot Selector */}
        <div className="grid grid-cols-4 gap-2">
          {SLOTS.map((slot) => {
            const active = mealSlot === slot.id;
            return (
              <button
                key={slot.id}
                type="button"
                onClick={() => setMealSlot(slot.id)}
                className={`btn-press min-h-[44px] rounded-md border px-2 text-xs font-medium ${
                  active
                    ? 'border-accent-primary bg-accent-primary text-accent-onPrimary font-semibold'
                    : 'border-subtle bg-surface text-ink-secondary'
                }`}
              >
                {isSimple && isTe ? slot.labelTe : slot.label}
              </button>
            );
          })}
        </div>

        {/* Photo + Voice/Text Input */}
        <section className="bento-card p-4 space-y-3.5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <label className="btn-press flex-1 min-h-[52px] rounded-md border border-dashed border-subtle bg-elevated px-3.5 flex items-center justify-center gap-2 cursor-pointer text-sm font-medium text-ink-primary">
              <Camera className="w-4 h-4 text-accent-primary" aria-hidden="true" />
              <span>{photoPreview ? 'Replace meal photo' : 'Snap or upload meal photo'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileSelect}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={handleVoiceDictation}
              className={`btn-press min-h-[52px] rounded-md border px-4 flex items-center justify-center gap-2 text-sm font-medium ${
                dictating
                  ? 'border-accent-voice bg-accent-voice text-accent-onPrimary'
                  : 'border-subtle bg-elevated text-ink-primary'
              }`}
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              <span>{dictating ? 'Listening…' : 'Dictate'}</span>
            </button>
          </div>

          {photoPreview && (
            <div className="relative rounded-md overflow-hidden border border-subtle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoPreview}
                alt="Meal preview"
                width={640}
                height={384}
                className="w-full max-h-52 object-cover"
              />
              <button
                type="button"
                onClick={() => {
                  setPhotoPreview(null);
                  setImageBase64(undefined);
                }}
                aria-label="Remove meal photo"
                className="btn-press absolute top-2 right-2 rounded-full bg-black/75 p-2 text-white"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div>
            <label htmlFor="meal-desc" className="block text-xs text-ink-secondary mb-1.5">
              Describe what you ate (English, Telugu, or Tenglish)
            </label>
            <textarea
              id="meal-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. 2 phulka, 150g grilled chicken, cucumber salad, 1 cup pappu"
              className="w-full rounded-md border border-subtle bg-elevated p-3 text-ink-primary placeholder:text-ink-muted"
            />
          </div>

          {selectedFoods.length > 0 && (
            <div className="space-y-2 border-t border-subtle pt-3">
              <p className="text-xs font-medium text-ink-secondary">Selected IFCT foods</p>
              {selectedFoods.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-md bg-elevated px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-primary truncate">
                      {item.name_en}
                    </p>
                    <p className="text-[11px] font-mono text-ink-muted tabular-nums">
                      {Math.round(item.calories * (item.quantity || 1))} kcal ·{' '}
                      {Number((item.protein_g * (item.quantity || 1)).toFixed(1))}g P
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => adjustQty(item.id, -0.5)}
                      aria-label={`Decrease ${item.name_en}`}
                      className="btn-press h-8 w-8 rounded-md bg-surface border border-subtle flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <span className="w-8 text-center font-mono text-xs tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustQty(item.id, 0.5)}
                      aria-label={`Increase ${item.name_en}`}
                      className="btn-press h-8 w-8 rounded-md bg-surface border border-subtle flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={analyzing}
            onClick={handleAnalyze}
            className="btn-press w-full min-h-[48px] rounded-md bg-accent-primary text-accent-onPrimary font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>{analyzing ? 'Analyzing meal…' : 'Analyze & Confirm Oil'}</span>
          </button>
        </section>

        {error && (
          <p role="alert" className="text-xs text-accent-danger px-1">
            {error}
          </p>
        )}

        {toast && (
          <div className="bento-card border-accent-success/50 p-3 flex items-center gap-2 text-xs text-accent-success">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{toast}</span>
          </div>
        )}

        {/* Searchable IFCT Staple Picker */}
        <section className="bento-card p-4 space-y-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search IFCT Indian foods"
              value={foodQuery}
              onChange={(e) => setFoodQuery(e.target.value)}
              placeholder="Search IFCT foods (idli, dosa, chicken, paneer, pappu…)"
              className="w-full min-h-[44px] rounded-md border border-subtle bg-elevated pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {foods.map((food) => (
              <button
                key={food.id}
                type="button"
                onClick={() => addFoodItem(food)}
                className="btn-press rounded-md border border-subtle bg-elevated px-3 py-2.5 text-left flex items-center justify-between gap-2 hover:border-white/20"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink-primary truncate">
                    {food.name_en}
                    {food.name_te ? ` · ${food.name_te}` : ''}
                  </p>
                  <p className="text-[11px] font-mono text-ink-muted tabular-nums">
                    {food.serving_label} · {food.calories} kcal · {food.protein_g}g P
                  </p>
                </div>
                <Plus className="w-4 h-4 text-accent-primary shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* Today's Logged Meals */}
        <section className="bento-card p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Utensils className="w-4 h-4 text-accent-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink-primary">
              Logged today ({todayMeals.length})
            </h2>
          </div>
          {todayMeals.length === 0 ? (
            <p className="text-xs text-ink-muted">No confirmed meals logged yet today.</p>
          ) : (
            <div className="space-y-2">
              {todayMeals.map((meal) => (
                <div
                  key={meal.id}
                  className="rounded-md border border-subtle bg-elevated px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold capitalize text-ink-primary">
                      {meal.meal_slot} · {meal.oil_level} oil ({meal.oil_tsp} tsp)
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {meal.items.map((i) => i.name_en).join(', ')}
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs tabular-nums shrink-0">
                    <p className="text-ink-primary font-semibold">{meal.total_calories} kcal</p>
                    <p className="text-accent-success">{meal.total_protein_g}g P</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {analysis && (
        <OilConfirmSheet
          open={sheetOpen}
          mealSlot={mealSlot}
          analysis={analysis}
          submitting={confirming}
          onClose={() => setSheetOpen(false)}
          onConfirm={handleConfirmSave}
        />
      )}

      <BottomNav mode={profile?.ui_mode || 'pro'} language={profile?.preferred_language || 'en'} />
    </main>
  );
}
