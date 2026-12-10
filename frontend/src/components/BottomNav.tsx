'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Camera, Dumbbell, LayoutGrid, Mic, ScanLine, Settings, Utensils } from 'lucide-react';
import { LiquidGlassTabBar } from '@/components/ui/liquid-glass-tab-bar';
import type { PreferredLanguage, UiMode } from '@/types/nutriva';

interface BottomNavProps {
  mode?: UiMode;
  language?: PreferredLanguage;
}

const icon = (Icon: typeof LayoutGrid) => <Icon strokeWidth={2} aria-hidden="true" />;

export function BottomNav({ mode = 'pro', language = 'en' }: BottomNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const te = language === 'te';

  const items =
    mode === 'simple'
      ? [
          { id: '/dashboard', label: te ? 'హోమ్' : 'Home', icon: icon(LayoutGrid) },
          { id: '/log/meal', label: te ? 'భోజనం' : 'Meal', icon: icon(Camera) },
          { id: '/coach', label: te ? 'మాట్లాడు' : 'Voice', icon: icon(Mic) },
          { id: '/settings', label: te ? 'సెట్టింగ్స్' : 'Settings', icon: icon(Settings) },
        ]
      : [
          { id: '/dashboard', label: 'Today', icon: icon(LayoutGrid) },
          { id: '/workouts/active', label: 'Train', icon: icon(Dumbbell) },
          { id: '/log/meal', label: 'Meal', icon: icon(Utensils) },
          { id: '/scan', label: 'Scan', icon: icon(ScanLine) },
          { id: '/settings', label: 'Setup', icon: icon(Settings) },
        ];

  // All /workouts/* pages live under the Train tab.
  const active =
    items.find((it) => pathname === it.id || pathname.startsWith(`${it.id}/`))?.id ??
    (pathname.startsWith('/workouts') ? '/workouts/active' : '');

  useEffect(() => {
    items.forEach((it) => router.prefetch(it.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const bar = (
    <LiquidGlassTabBar
      items={items}
      value={active}
      // Each page mounts its own bar, so let the lens glide before the route swaps it out.
      onChange={(href) => window.setTimeout(() => router.push(href), 150)}
      tone={mode === 'simple' ? 'light' : 'dark'}
      accentColor="var(--accent-pink)"
      label="Primary navigation"
    />
  );

  return (
    <nav aria-label="Primary navigation" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 nav-safe-inset px-3 pb-3">
      <div className="mx-auto flex max-w-md items-center gap-2.5 md:max-w-lg">
        <div className="pointer-events-auto flex-1">{bar}</div>
        {mode === 'simple' ? null : (
          <Link
            href="/coach"
            aria-label="Open AI Voice Coach"
            className={`pointer-events-auto btn-press flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-accent-primary text-accent-onPrimary shadow-sm ${
              pathname.startsWith('/coach') ? 'ring-2 ring-white/40' : ''
            }`}
          >
            <Mic className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
          </Link>
        )}
      </div>
    </nav>
  );
}
