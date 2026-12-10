'use client';

import React, { useEffect, useRef, useState } from 'react';

interface DotNumberProps {
  value: number;
  decimals?: number;
  className?: string;
  /** Thousands separators, e.g. 5,548 steps. */
  grouped?: boolean;
}

const DURATION_MS = 700;

/** Dot-matrix numeral that counts up to its value whenever the value changes. */
export function DotNumber({ value, decimals = 0, className = '', grouped = false }: DotNumberProps) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(0);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const from = fromRef.current;
    fromRef.current = value;
    if (reduce || from === value) {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(from + (value - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  const text = shown.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: grouped,
  });

  return <span className={`font-dot tabular-nums ${className}`}>{text}</span>;
}
