'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Camera,
  Dumbbell,
  LayoutGrid,
  Mic,
  ScanLine,
  Settings,
  Utensils,
} from 'lucide-react';
import type { PreferredLanguage, UiMode } from '@/types/nutriva';

interface BottomNavProps {
  mode?: UiMode;
  language?: PreferredLanguage;
}

export function BottomNav({ mode = 'pro', language = 'en' }: BottomNavProps) {
  const pathname = usePathname();

  if (mode === 'simple') {
    const items = [
      {
        href: '/dashboard',
        label: language === 'te' ? 'హోమ్' : 'Home',
        icon: LayoutGrid,
      },
      {
        href: '/log/meal',
        label: language === 'te' ? 'భోజనం' : 'Meal',
        icon: Camera,
      },
      {
        href: '/coach',
        label: language === 'te' ? 'మాట్లాడు' : 'Voice',
        icon: Mic,
      },
      {
        href: '/settings',
        label: language === 'te' ? 'సెట్టింగ్స్' : 'Settings',
        icon: Settings,
      },
    ];

    return (
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 inset-x-0 z-40 nav-safe-inset px-3 pb-3"
      >
        <div className="mx-auto max-w-md liquid-dock rounded-[24px] p-1.5 grid grid-cols-4 gap-1">
          {items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`btn-press flex flex-col items-center justify-center min-h-[54px] rounded-[18px] px-2 text-xs font-medium ${
                  active
                    ? 'bg-accent-primary text-accent-onPrimary'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    );
  }

  const proItems = [
    { href: '/dashboard', label: 'Today', icon: LayoutGrid },
    { href: '/workouts/active', label: 'Train', icon: Dumbbell },
    { href: '/log/meal', label: 'Meal', icon: Utensils },
    { href: '/scan', label: 'Scan', icon: ScanLine },
    { href: '/settings', label: 'Setup', icon: Settings },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-40 nav-safe-inset px-3 pb-3 pointer-events-none"
    >
      <div className="mx-auto max-w-md md:max-w-lg flex items-center gap-2.5">
        <div className="pointer-events-auto flex-1 liquid-dock rounded-full px-2 py-1.5 grid grid-cols-5 items-center gap-1">
          {proItems.map((item) => {
            const active =
              pathname === item.href ||
              (item.href === '/workouts/active' && pathname.startsWith('/workouts'));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`btn-press relative flex flex-col items-center justify-center min-h-[44px] rounded-full px-1 py-1 text-[11px] font-medium ${
                  active
                    ? 'bg-white/12 text-ink-primary'
                    : 'text-ink-muted hover:text-ink-secondary'
                }`}
              >
                <Icon
                  className={`w-[18px] h-[18px] ${
                    active ? 'text-accent-primary' : ''
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="mt-0.5 leading-none">{item.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="mt-0.5 h-1 w-1 rounded-full bg-accent-primary"
                  />
                )}
              </Link>
            );
          })}
        </div>

        <Link
          href="/coach"
          aria-label="Open AI Voice Coach"
          className={`pointer-events-auto btn-press flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-white/15 bg-accent-primary text-accent-onPrimary shadow-sm ${
            pathname.startsWith('/coach') ? 'ring-2 ring-white/40' : ''
          }`}
        >
          <Mic className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>
    </nav>
  );
}
