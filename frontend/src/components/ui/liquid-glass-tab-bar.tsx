'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface LiquidGlassTabItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

export interface LiquidGlassTabBarProps {
  items: LiquidGlassTabItem[];
  value?: string;
  onChange?: (id: string) => void;
  /** Colour of the tab seen through the lens. */
  accentColor?: string;
  /** Smoked glass for dark pages, frosted glass for light ones. */
  tone?: 'dark' | 'light';
  label?: string;
  className?: string;
}

const TONES = {
  dark: {
    base: 'linear-gradient(180deg, rgba(44,42,48,0.72) 0%, rgba(22,21,24,0.62) 55%, rgba(34,32,37,0.70) 100%)',
    shadow: [
      '0 14px 36px -10px rgba(0,0,0,0.65)',
      '0 2px 8px rgba(0,0,0,0.35)',
      'inset 0 1px 1px rgba(255,255,255,0.16)',
      'inset 0 -1px 1.5px rgba(255,255,255,0.06)',
      '0 0 0 1px rgba(255,255,255,0.07)',
    ].join(', '),
    rim: 'linear-gradient(180deg, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0.05) 50%, rgba(255,255,255,0.22) 100%)',
    ink: 'rgba(255,255,255,0.62)',
    rest: 'rgba(255,255,255,0.08)',
    lensShine: 'rgba(255,255,255,0.55)',
  },
  light: {
    base: 'linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.62) 55%, rgba(255,255,255,0.70) 100%)',
    shadow: [
      '0 14px 36px -10px rgba(0,0,0,0.22)',
      '0 2px 8px rgba(0,0,0,0.08)',
      'inset 0 1.5px 1.5px rgba(255,255,255,0.94)',
      'inset 0 -1.5px 2px rgba(255,255,255,0.65)',
      '0 0 0 1px rgba(0,0,0,0.06)',
    ].join(', '),
    rim: 'linear-gradient(180deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0.85) 100%)',
    ink: '#3f3f46',
    rest: 'rgba(0,0,0,0.07)',
    lensShine: 'rgba(255,255,255,0.96)',
  },
} as const;

const RING_MASK: React.CSSProperties = {
  WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  WebkitMaskComposite: 'xor',
  maskComposite: 'exclude',
};

function rubberBandClamp(val: number, min: number, max: number, overscroll = 14): number {
  if (val < min) return min - overscroll * (1 - Math.exp(-(min - val) / 42));
  if (val > max) return max + overscroll * (1 - Math.exp(-(val - max) / 42));
  return val;
}

/**
 * iOS-style liquid-glass tab bar: tap to hop the lens with a spring, or press and drag
 * it across tabs; the lens magnifies the accent-coloured copy of the tabs underneath.
 */
export function LiquidGlassTabBar({
  items,
  value: controlledValue,
  onChange,
  accentColor = 'var(--accent-pink)',
  tone = 'dark',
  label = 'App navigation',
  className = '',
}: LiquidGlassTabBarProps) {
  const t = TONES[tone];
  const [internalId, setInternalId] = useState(items[0]?.id ?? '');
  const activeId = controlledValue !== undefined ? controlledValue : internalId;
  const activeIndex = items.findIndex((item) => item.id === activeId);
  const hasActive = activeIndex >= 0;

  const barRef = useRef<HTMLDivElement>(null);
  const baseLayerRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const restFillRef = useRef<HTMLDivElement>(null);
  const glassShellRef = useRef<HTMLDivElement>(null);
  const accentLayerRef = useRef<HTMLDivElement>(null);

  const gestureRef = useRef({ downX: 0, downTime: 0, didDrag: false, startCenterX: 0 });
  const physicsRef = useRef({
    x: 0,
    vx: 0,
    targetX: 0,
    lift: 0,
    vLift: 0,
    targetLift: 0,
    dragging: false,
    initialized: false,
    barWidth: 0,
    barHeight: 64,
    padding: 5,
    slotWidth: 0,
    reducedMotion: false,
  });
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    physicsRef.current.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const getTabCenter = useCallback((index: number, slotW: number, pad: number) => pad + (index + 0.5) * slotW, []);

  const measureGeometry = useCallback(() => {
    const bar = barRef.current;
    if (!bar) return null;
    const rect = bar.getBoundingClientRect();
    const padding = 5;
    const slotWidth = Math.max(0, rect.width - padding * 2) / Math.max(1, items.length);
    return { barWidth: rect.width, barHeight: rect.height || 64, padding, slotWidth };
  }, [items.length]);

  const applyDOM = useCallback((centerX: number, vx: number, lift: number) => {
    const p = physicsRef.current;
    const lens = lensRef.current;
    if (!p.slotWidth || !p.barWidth || !lens) return;

    const W = p.barWidth;
    const H = p.barHeight;
    const clampedLift = Math.max(0, Math.min(1.18, lift));
    const visualLift = Math.max(0, Math.min(1, lift));
    const restW = p.slotWidth;
    const restH = H - 8;
    const liftedW = p.slotWidth + 24;
    const liftedH = H + 18;

    // Fast drags stretch the lens sideways and squash it, like a droplet.
    const velNorm = Math.min(1, (p.reducedMotion ? 0 : Math.abs(vx)) / 1150);
    const w = (restW + (liftedW - restW) * clampedLift) * (1 + velNorm * 0.28 * visualLift);
    const h = Math.max(restH, (restH + (liftedH - restH) * clampedLift) * (1 - velNorm * 0.14 * visualLift));
    const bx = centerX - w / 2;
    const by = H / 2 - h / 2;

    lens.style.opacity = '1';
    lens.style.width = `${w.toFixed(2)}px`;
    lens.style.height = `${h.toFixed(2)}px`;
    lens.style.transform = `translate3d(${bx.toFixed(2)}px, ${by.toFixed(2)}px, 0)`;

    if (restFillRef.current) restFillRef.current.style.opacity = `${Math.max(0, 1 - visualLift * 1.9).toFixed(3)}`;
    if (glassShellRef.current) glassShellRef.current.style.opacity = `${Math.min(1, visualLift * 1.25).toFixed(3)}`;

    const accent = accentLayerRef.current;
    if (accent) {
      const mag = p.reducedMotion ? 1 : 1 + 0.16 * visualLift;
      accent.style.width = `${W.toFixed(2)}px`;
      accent.style.height = `${H.toFixed(2)}px`;
      accent.style.transform = `translate3d(${(w / 2 - centerX * mag).toFixed(2)}px, ${(h / 2 - (H / 2) * mag).toFixed(2)}px, 0) scale(${mag.toFixed(4)})`;
    }

    // Cut the plain icons out under the lens so only the accent copy shows there.
    const base = baseLayerRef.current;
    if (base) {
      const r = Math.max(0, Math.min(w, h) / 2 - 0.05);
      const x1 = bx + r;
      const x2 = Math.max(x1, bx + w - r);
      const y1 = by;
      const y2 = by + h;
      base.style.clipPath = `path(evenodd, "M -120 -120 H ${(W + 120).toFixed(1)} V ${(H + 120).toFixed(1)} H -120 Z M ${x1.toFixed(2)} ${y1.toFixed(2)} H ${x2.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} H ${x1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z")`;
    }
  }, []);

  const startLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastTimeRef.current = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - (lastTimeRef.current ?? now)) / 1000));
      lastTimeRef.current = now;
      const p = physicsRef.current;

      // Damped springs: stiffer while the finger is down so the lens tracks it closely.
      const k = p.dragging ? 540 : 280;
      const c = p.dragging ? 31 : 20.5;
      p.vx += ((p.targetX - p.x) * k - p.vx * c) * dt;
      p.x += p.vx * dt;

      const rising = p.targetLift > p.lift;
      p.vLift += ((p.targetLift - p.lift) * (rising ? 420 : 280) - p.vLift * (rising ? 23 : 22)) * dt;
      p.lift = Math.max(0, p.lift + p.vLift * dt);

      applyDOM(p.x, p.vx, p.lift);

      const settled =
        !p.dragging &&
        Math.abs(p.targetX - p.x) < 0.06 &&
        Math.abs(p.vx) < 0.35 &&
        Math.abs(p.targetLift - p.lift) < 0.002 &&
        Math.abs(p.vLift) < 0.015;
      if (settled) {
        Object.assign(p, { x: p.targetX, vx: 0, lift: p.targetLift, vLift: 0 });
        applyDOM(p.x, 0, p.lift);
        rafRef.current = null;
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [applyDOM]);

  useEffect(() => {
    const syncLayout = () => {
      const geo = measureGeometry();
      if (!geo || !geo.slotWidth) return;
      const p = physicsRef.current;
      Object.assign(p, geo);
      if (!hasActive) {
        if (lensRef.current) lensRef.current.style.opacity = '0';
        if (baseLayerRef.current) baseLayerRef.current.style.clipPath = 'none';
        p.initialized = false;
        return;
      }
      const centerX = getTabCenter(activeIndex, geo.slotWidth, geo.padding);
      if (!p.initialized) {
        p.x = centerX;
        p.targetX = centerX;
        p.initialized = true;
        applyDOM(centerX, 0, p.lift);
      } else if (!p.dragging) {
        p.targetX = centerX;
        startLoop();
      }
    };
    syncLayout();
    const ro = new ResizeObserver(syncLayout);
    if (barRef.current) ro.observe(barRef.current);
    return () => ro.disconnect();
  }, [activeIndex, hasActive, applyDOM, getTabCenter, measureGeometry, startLoop]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    },
    []
  );

  const findNearestIndex = (x: number, slotW: number, pad: number) =>
    Math.max(0, Math.min(items.length - 1, Math.round((x - pad) / Math.max(1, slotW) - 0.5)));

  const commitTab = (index: number, withFlight = false) => {
    const clamped = Math.max(0, Math.min(items.length - 1, index));
    const target = items[clamped];
    if (!target) return;
    const p = physicsRef.current;
    if (!p.initialized) {
      // Coming from a page outside the bar: start the lens where the finger is.
      p.initialized = true;
      p.x = getTabCenter(clamped, p.slotWidth, p.padding);
    }
    p.targetX = getTabCenter(clamped, p.slotWidth, p.padding);
    if (withFlight) {
      p.targetLift = 1;
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = window.setTimeout(() => {
        if (!physicsRef.current.dragging) {
          physicsRef.current.targetLift = 0;
          startLoop();
        }
      }, 210);
    }
    if (controlledValue === undefined) setInternalId(target.id);
    if (target.id !== activeId) onChange?.(target.id);
    startLoop();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const bar = barRef.current;
    if (!bar) return;
    bar.setPointerCapture(e.pointerId);
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    const geo = measureGeometry();
    const p = physicsRef.current;
    if (geo) Object.assign(p, geo);
    const idx = findNearestIndex(e.clientX - bar.getBoundingClientRect().left, p.slotWidth, p.padding);
    const center = getTabCenter(idx, p.slotWidth, p.padding);
    if (!p.initialized) {
      p.initialized = true;
      p.x = center;
    }
    p.dragging = true;
    p.targetLift = 1;
    p.targetX = center;
    gestureRef.current = { downX: e.clientX, downTime: performance.now(), didDrag: false, startCenterX: center };
    startLoop();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = physicsRef.current;
    if (!p.dragging) return;
    const deltaX = e.clientX - gestureRef.current.downX;
    if (!gestureRef.current.didDrag) {
      if (Math.abs(deltaX) <= 3) return;
      gestureRef.current.didDrag = true;
    }
    const minX = getTabCenter(0, p.slotWidth, p.padding);
    const maxX = getTabCenter(items.length - 1, p.slotWidth, p.padding);
    p.targetX = rubberBandClamp(gestureRef.current.startCenterX + deltaX, minX, maxX, 14);
    startLoop();
  };

  const handlePointerUp = () => {
    const p = physicsRef.current;
    if (!p.dragging) return;
    p.dragging = false;
    const quickTap = !gestureRef.current.didDrag && performance.now() - gestureRef.current.downTime < 240;
    // Project a flick forward a little so a fast swipe lands on the tab it was heading for.
    const projectedX = gestureRef.current.didDrag ? p.targetX + p.vx * 0.03 : p.targetX;
    const idx = findNearestIndex(projectedX, p.slotWidth, p.padding);
    if (quickTap) {
      commitTab(idx, true);
    } else {
      p.targetLift = 0;
      commitTab(idx, false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const from = hasActive ? activeIndex : 0;
    const keys: Record<string, number> = {
      ArrowRight: (from + 1) % items.length,
      ArrowLeft: (from - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    if (e.key in keys) {
      e.preventDefault();
      commitTab(keys[e.key], true);
    } else if ((e.key === 'Enter' || e.key === ' ') && hasActive) {
      e.preventDefault();
      onChange?.(items[activeIndex].id);
    }
  };

  const tabGrid = (color: string, interactive: boolean) => (
    <div className="grid h-full w-full items-center" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item, idx) => (
        <div
          key={item.id}
          {...(interactive ? { role: 'tab', 'aria-selected': idx === activeIndex, 'aria-label': item.label } : {})}
          className="flex h-full min-w-0 flex-col items-center justify-center gap-[3px]"
          style={{ color }}
        >
          <span className="flex items-center justify-center [&_svg]:h-[22px] [&_svg]:w-[22px]">{item.icon}</span>
          <span className="max-w-full truncate px-0.5 text-[11px] font-semibold leading-[12px] tracking-[-0.01em]">
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <div className={`relative inline-flex w-full select-none ${className}`}>
      <div
        ref={barRef}
        role="tablist"
        aria-label={label}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        className="relative flex h-[64px] w-full cursor-grab touch-none items-center rounded-full px-[5px] focus-visible:outline-none focus-visible:ring-2 active:cursor-grabbing"
        style={{ '--tw-ring-color': accentColor } as React.CSSProperties}
      >
        {/* Translucent glass base */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
          style={{
            background: t.base,
            backdropFilter: 'blur(24px) saturate(1.85)',
            WebkitBackdropFilter: 'blur(24px) saturate(1.85)',
            boxShadow: t.shadow,
          }}
        >
          <div className="absolute inset-0 rounded-full opacity-50" style={{ padding: '1.5px', background: t.rim, ...RING_MASK }} />
        </div>

        {/* Plain tabs, cut out under the lens */}
        <div ref={baseLayerRef} className="pointer-events-none absolute inset-0 z-10 flex items-center px-[5px]">
          {tabGrid(t.ink, true)}
        </div>

        {/* The liquid-glass lens */}
        <div
          ref={lensRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute left-0 top-0 z-20 overflow-hidden rounded-full will-change-transform"
        >
          <div
            ref={restFillRef}
            className="absolute inset-0 rounded-full"
            style={{ backgroundColor: t.rest, boxShadow: `inset 0 1px 1px ${t.lensShine}` }}
          />
          {/* Accent-coloured copy of the tabs, magnified inside the lens */}
          <div ref={accentLayerRef} style={{ transformOrigin: '0 0' }} className="absolute left-0 top-0 flex items-center px-[5px] will-change-transform">
            {tabGrid(accentColor, false)}
          </div>
          <div
            ref={glassShellRef}
            className="absolute inset-0 rounded-full opacity-0"
            style={{
              backdropFilter: 'saturate(1.75) contrast(1.05) brightness(1.04)',
              WebkitBackdropFilter: 'saturate(1.75) contrast(1.05) brightness(1.04)',
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.02) 45%, rgba(255,255,255,0.12) 86%, rgba(255,255,255,0.24) 100%)',
              boxShadow: [
                '0 8px 22px rgba(0,0,0,0.30)',
                '0 0 0 0.75px rgba(255,255,255,0.10)',
                `inset 0 1.5px 2px ${t.lensShine}`,
                'inset 0 -1.5px 2px rgba(255,255,255,0.40)',
                'inset 0 0 10px rgba(255,255,255,0.14)',
              ].join(', '),
            }}
          >
            <div
              className="absolute inset-0 rounded-full"
              style={{
                padding: '1.5px',
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.34) 48%, rgba(255,255,255,0.92) 100%)',
                ...RING_MASK,
              }}
            />
            {/* Pink-tinted chromatic edge instead of the original blue/orange */}
            <div
              className="absolute inset-0 rounded-full opacity-60"
              style={{
                padding: '2px',
                background: 'linear-gradient(90deg, rgba(242,138,184,0.6) 0%, transparent 18%, transparent 82%, rgba(255,186,214,0.5) 100%)',
                ...RING_MASK,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default LiquidGlassTabBar;
