'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import type { WorkoutPlan } from '@/types/nutriva';
import { WEEK_DAY_KEYS, isRestDay, localIsoDate } from '@/lib/workoutPlan';

interface WeeklyScheduleCardProps {
  plan: WorkoutPlan | null;
  /** Local YYYY-MM-DD dates that have at least one logged exercise. */
  trainedDates: Set<string>;
  goalDate?: string | null;
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

function programWeek(plan: WorkoutPlan | null, goalDate?: string | null) {
  if (!plan?.created_at) return null;
  const start = new Date(plan.created_at).getTime();
  const current = Math.max(1, Math.floor((Date.now() - start) / MS_PER_WEEK) + 1);
  const total = goalDate ? Math.max(current, Math.ceil((new Date(goalDate).getTime() - start) / MS_PER_WEEK)) : null;
  return { current, total };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function WeeklyScheduleCard({ plan, trainedDates, goalDate }: WeeklyScheduleCardProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const todayRef = useRef<HTMLAnchorElement>(null);

  const now = new Date();
  const todayIso = localIsoDate(now);
  const planStartIso = plan?.created_at ? localIsoDate(new Date(plan.created_at)) : todayIso;
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));

  const days = WEEK_DAY_KEYS.map((key, idx) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + idx);
    const iso = localIsoDate(date);
    const planDay = plan?.days?.[key];
    return {
      key,
      label: iso === todayIso ? 'Today' : DAY_LABELS[idx],
      dateNum: date.getDate(),
      isToday: iso === todayIso,
      // Only days the plan already covered can be missed.
      isPast: iso < todayIso && iso >= planStartIso,
      trained: trainedDates.has(iso),
      rest: plan ? isRestDay(planDay) : false,
    };
  });

  // Keep today's chip in view without moving the page vertically.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const chip = todayRef.current;
    if (scroller && chip) {
      scroller.scrollLeft = chip.offsetLeft - (scroller.clientWidth - chip.clientWidth) / 2;
    }
  }, []);

  const week = programWeek(plan, goalDate);

  return (
    <section aria-labelledby="weekly-schedule-title" className="schedule-card rounded-[30px] p-4 pb-5">
      <div className="flex items-center justify-between px-1">
        <h2 id="weekly-schedule-title" className="text-lg font-normal text-ink-primary">
          Weekly schedule
        </h2>
        {week ? (
          <p className="font-mono text-sm tabular-nums text-ink-secondary">
            <span className="text-accent-primary">W{pad2(week.current)}</span>
            {week.total ? ` / ${pad2(week.total)}` : ''}
          </p>
        ) : null}
      </div>

      {plan ? (
        <div ref={scrollerRef} className="mt-4 flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {days.map((d) => (
            <Link
              key={d.key}
              ref={d.isToday ? todayRef : undefined}
              href={`/workouts/active?day=${d.key}`}
              aria-label={`${d.label} ${d.dateNum}: ${d.trained ? 'trained' : d.rest ? 'rest day' : d.isPast ? 'missed' : 'planned'}`}
              aria-current={d.isToday ? 'date' : undefined}
              className={`btn-press flex shrink-0 flex-col items-center justify-between gap-3 rounded-[22px] border py-4 ${
                d.isToday ? 'w-[72px] border-white/20 bg-white/[0.16]' : 'w-[62px] border-white/10 bg-black/25'
              }`}
            >
              <span className={`text-sm ${d.isToday ? 'text-ink-primary' : 'text-ink-secondary'}`}>{d.label}</span>
              <span className={`font-mono tabular-nums ${d.isToday ? 'text-xl text-ink-primary' : 'text-base text-ink-primary'}`}>
                {d.dateNum}
              </span>
              <span className="flex h-7 items-center justify-center">
                {d.trained ? (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10">
                    <Check className="h-3.5 w-3.5 text-accent-primary" strokeWidth={2.25} aria-hidden="true" />
                  </span>
                ) : d.rest ? (
                  <span className="text-sm text-ink-muted">Rest</span>
                ) : d.isToday ? (
                  <span className="today-dot h-3.5 w-3.5 rounded-full bg-accent-primary" aria-hidden="true" />
                ) : (
                  <span
                    className={`h-3 w-3 rounded-full ${d.isPast ? 'border border-white/25' : 'bg-white/25'}`}
                    aria-hidden="true"
                  />
                )}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-[22px] border border-white/10 bg-black/25 p-4">
          <p className="text-sm text-ink-secondary">Pick a weekly split to see your schedule here.</p>
          <Link
            href="/workouts/plan"
            className="btn-press shrink-0 rounded-full bg-accent-primary px-4 py-2 text-xs font-semibold text-accent-onPrimary"
          >
            Choose split
          </Link>
        </div>
      )}
    </section>
  );
}
