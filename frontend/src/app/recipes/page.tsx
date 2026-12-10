'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChefHat, Clock } from 'lucide-react';
import { BottomNav } from '@/components/BottomNav';
import { getProfile, suggestRecipes } from '@/lib/api';
import type { Profile, Recipe } from '@/types/nutriva';

const QUICK_ADD: Record<string, string[]> = {
  veg: ['paneer', 'soya chunks', 'moong dal', 'chana', 'curd', 'oats', 'spinach', 'onion', 'tomato', 'capsicum'],
  eggetarian: ['eggs', 'paneer', 'moong dal', 'curd', 'oats', 'spinach', 'onion', 'tomato', 'capsicum'],
  non_veg: ['chicken', 'eggs', 'fish', 'paneer', 'curd', 'spinach', 'onion', 'tomato', 'capsicum', 'lemon'],
};

export default function RecipesPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [text, setText] = useState('');
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(0);

  useEffect(() => {
    getProfile().then(setProfile).catch(() => setProfile(null));
  }, []);

  const diet = profile?.diet_type || 'veg';
  const have = text.split(/[,\n]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);

  function toggle(item: string) {
    const next = have.includes(item) ? have.filter((h) => h !== item) : [...have, item];
    setText(next.join(', '));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await suggestRecipes(text.trim());
      setRecipes(res.recipes);
      setOpen(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not get recipes. Try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-md space-y-4 px-4 pt-4 safe-bottom-nav md:max-w-2xl">
        <header className="flex items-center gap-3 pt-2">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="btn-press flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink-primary"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-2xl leading-tight text-ink-primary">Cook with what you have</h1>
            <p className="text-sm text-ink-muted">
              {diet === 'veg' ? 'Vegetarian' : diet === 'eggetarian' ? 'Veg + eggs' : 'Non-veg'} recipes, sized to what&apos;s
              left of today
            </p>
          </div>
        </header>

        <form onSubmit={submit} className="widget-in space-y-3 rounded-[28px] bg-surface p-5">
          <label htmlFor="pantry" className="text-[11px] font-medium uppercase tracking-[0.04em] text-ink-muted">
            Ingredients in your kitchen
          </label>
          <textarea
            id="pantry"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. paneer, onion, tomato, capsicum"
            className="w-full resize-none rounded-2xl border border-subtle bg-elevated p-3 text-base text-ink-primary placeholder:text-ink-muted"
          />
          <div className="flex flex-wrap gap-2" aria-label="Quick add">
            {(QUICK_ADD[diet] || QUICK_ADD.veg).map((item) => {
              const on = have.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggle(item)}
                  aria-pressed={on}
                  className={`btn-press min-h-[36px] rounded-full border px-3 text-sm transition-colors duration-150 ${
                    on ? 'border-accent-primary bg-accent-primary text-accent-onPrimary' : 'border-white/15 text-ink-secondary'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={loading || text.trim().length < 2}
            className="btn-press flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent-primary text-base font-medium text-accent-onPrimary disabled:opacity-50"
          >
            <ChefHat className="h-5 w-5" aria-hidden="true" />
            {loading ? 'Finding recipes…' : 'Suggest recipes'}
          </button>
        </form>

        {error ? (
          <p role="alert" className="rounded-2xl border border-accent-danger p-4 text-sm text-accent-danger">
            {error}
          </p>
        ) : null}

        {recipes && recipes.length === 0 ? (
          <p className="rounded-[28px] bg-surface p-5 text-sm text-ink-secondary">
            No recipe fits those ingredients yet. Add a main item such as{' '}
            {diet === 'non_veg' ? 'chicken, eggs, fish or paneer' : diet === 'eggetarian' ? 'eggs, paneer or dal' : 'paneer, soya, dal or chana'}.
          </p>
        ) : null}

        {recipes?.map((r, idx) => {
          const expanded = open === idx;
          return (
            <article
              key={r.title}
              className="widget-in rounded-[28px] bg-surface p-5"
              style={{ '--i': idx + 1 } as React.CSSProperties}
            >
              <button
                type="button"
                onClick={() => setOpen(expanded ? -1 : idx)}
                aria-expanded={expanded}
                className="flex w-full items-start justify-between gap-3 text-left"
              >
                <div>
                  <h2 className="text-lg leading-tight text-ink-primary">{r.title}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {r.time_mins} min · serves {r.servings}
                  </p>
                </div>
                <span className="shrink-0 text-right">
                  <span className="block font-dot text-xl leading-none text-ink-primary">{r.per_serving.calories}</span>
                  <span className="text-[11px] text-ink-muted">kcal · {r.per_serving.protein_g} g P</span>
                </span>
              </button>

              {expanded ? (
                <div className="sheet-enter mt-4 space-y-4">
                  <ul className="space-y-1 text-sm">
                    {r.ingredients.map((ing) => (
                      <li key={ing.item} className="flex justify-between gap-3">
                        <span className="capitalize text-ink-primary">{ing.item}</span>
                        <span className="text-right text-ink-muted">{ing.quantity}</span>
                      </li>
                    ))}
                  </ul>
                  {r.missing.length ? (
                    <p className="text-xs text-ink-muted">Also useful if you have it: {r.missing.join(', ')}</p>
                  ) : null}
                  <ol className="space-y-2.5">
                    {r.steps.map((step, n) => (
                      <li key={n} className="flex gap-3 text-sm leading-relaxed text-ink-secondary">
                        <span className="font-dot text-base leading-6 text-accent-primary">{n + 1}</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="text-[11px] text-ink-muted">
                    Per serving, approx.: {r.per_serving.carbs_g} g carbs · {r.per_serving.fat_g} g fat
                  </p>
                </div>
              ) : null}
            </article>
          );
        })}

      </div>
      {profile ? <BottomNav mode={profile.ui_mode} language={profile.preferred_language} /> : null}
    </main>
  );
}
