'use client';

import React from 'react';
import type { WeightUnit } from '@/types/nutriva';

interface UnitTogglePillProps {
  unit: WeightUnit;
  onChange: (nextUnit: WeightUnit) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  label?: string;
}

/**
 * 140ms composite-only sliding pill toggle for instant lbs | kg switching.
 */
export function UnitTogglePill({
  unit,
  onChange,
  size = 'sm',
  disabled = false,
  label = 'Weight unit',
}: UnitTogglePillProps) {
  const isKg = unit === 'kg';
  const heightCls = size === 'md' ? 'h-10 w-[108px]' : 'h-8 w-[92px]';

  return (
    <div
      role="group"
      aria-label={label}
      className={`relative inline-grid grid-cols-2 items-center rounded-full border border-subtle bg-elevated p-0.5 select-none ${heightCls} ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      }`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-accent-primary"
        style={{
          transform: isKg ? 'translateX(100%)' : 'translateX(0%)',
          transition: 'transform 140ms cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      />
      <button
        type="button"
        onClick={() => onChange('lbs')}
        aria-pressed={!isKg}
        className={`relative z-10 h-full rounded-full font-mono text-xs font-medium tracking-wide transition-colors duration-150 active:scale-[0.97] ${
          !isKg ? 'text-accent-onPrimary' : 'text-ink-secondary'
        }`}
      >
        lbs
      </button>
      <button
        type="button"
        onClick={() => onChange('kg')}
        aria-pressed={isKg}
        className={`relative z-10 h-full rounded-full font-mono text-xs font-medium tracking-wide transition-colors duration-150 active:scale-[0.97] ${
          isKg ? 'text-accent-onPrimary' : 'text-ink-secondary'
        }`}
      >
        kg
      </button>
    </div>
  );
}
