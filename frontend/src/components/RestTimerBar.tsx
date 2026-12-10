'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  SkipForward,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';

export interface RestTimerBarProps {
  visible: boolean;
  initialSeconds?: number;
  resetToken?: number;
  onDismiss: () => void;
}

const PRESETS = [60, 90, 120];
const TOTAL_DIAL_TICKS = 72;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function RestTimerBar({
  visible,
  initialSeconds = 90,
  resetToken = 0,
  onDismiss,
}: RestTimerBarProps) {
  const [totalSeconds, setTotalSeconds] = useState<number>(initialSeconds);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(initialSeconds);
  const [running, setRunning] = useState<boolean>(true);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const completedChimeFired = useRef<boolean>(false);

  useEffect(() => {
    if (!visible) return;
    setTotalSeconds(initialSeconds);
    setRemainingSeconds(initialSeconds);
    setRunning(true);
    completedChimeFired.current = false;
  }, [visible, initialSeconds, resetToken]);

  const playChimeAndVibrate = useCallback(() => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([120, 60, 180]);
      } catch {
        // Ignore vibrate failure on desktop
      }
    }
    if (muted || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playTone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      playTone(659.25, now, 0.22);
      playTone(880, now + 0.16, 0.32);
    } catch {
      // AudioContext may be blocked before user gesture
    }
  }, [muted]);

  useEffect(() => {
    if (!visible || !running) return;
    const interval = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          if (!completedChimeFired.current) {
            completedChimeFired.current = true;
            playChimeAndVibrate();
          }
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [visible, running, playChimeAndVibrate]);

  if (!visible) return null;

  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, remainingSeconds / totalSeconds)) : 0;
  const activeTicks = Math.round(progress * TOTAL_DIAL_TICKS);

  const adjustTime = (delta: number) => {
    completedChimeFired.current = false;
    setRemainingSeconds((prev) => {
      const next = Math.max(0, prev + delta);
      if (next > totalSeconds) {
        setTotalSeconds(next);
      }
      return next;
    });
    if (delta > 0 && remainingSeconds === 0) {
      setRunning(true);
    }
  };

  const applyPreset = (secs: number) => {
    completedChimeFired.current = false;
    setTotalSeconds(secs);
    setRemainingSeconds(secs);
    setRunning(true);
  };

  return (
    <aside
      aria-label="Rest timer"
      className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto w-full max-w-md px-4"
    >
      <div
        className="sheet-enter liquid-dock volt-rim-olive rounded-[26px] p-3.5 text-ink-primary shadow-xl"
        style={{
          transition: 'transform 260ms var(--ease-drawer), opacity 200ms var(--ease-out)',
        }}
      >
        {/* Expanded 360° 72-Tick Radial Dial */}
        {expanded ? (
          <div className="mb-3 flex flex-col items-center pt-1">
            <div className="relative flex h-44 w-44 items-center justify-center">
              <svg viewBox="0 0 180 180" className="h-full w-full" aria-hidden="true">
                {Array.from({ length: TOTAL_DIAL_TICKS }, (_, idx) => {
                  const angleDeg = (idx / TOTAL_DIAL_TICKS) * 360 - 90;
                  const rad = (angleDeg * Math.PI) / 180;
                  const rOuter = 82;
                  const rInner = idx % 6 === 0 ? 70 : 74;
                  const x1 = 90 + Math.cos(rad) * rInner;
                  const y1 = 90 + Math.sin(rad) * rInner;
                  const x2 = 90 + Math.cos(rad) * rOuter;
                  const y2 = 90 + Math.sin(rad) * rOuter;
                  const isRemaining = idx < activeTicks;
                  return (
                    <line
                      key={idx}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={isRemaining ? 'var(--accent-primary)' : 'currentColor'}
                      strokeOpacity={isRemaining ? 0.95 : 0.22}
                      strokeWidth={idx % 6 === 0 ? 2.2 : 1.5}
                      strokeLinecap="round"
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[11px] font-medium text-ink-muted">Rest timer</span>
                <span
                  aria-live="polite"
                  className="font-dot text-4xl tracking-tight tabular-nums text-ink-primary"
                >
                  {formatClock(remainingSeconds)}
                </span>
                <span className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                  {remainingSeconds === 0 ? 'Ready for next set' : `${Math.round(progress * 100)}% left`}
                </span>
              </div>
            </div>

            {/* Presets */}
            <div className="mt-2 flex items-center gap-2">
              {PRESETS.map((secs) => (
                <button
                  key={secs}
                  type="button"
                  onClick={() => applyPreset(secs)}
                  className={`min-h-[34px] rounded-full border px-3 font-mono text-xs tabular-nums active:scale-[0.96] transition-transform duration-150 ease-out ${
                    totalSeconds === secs
                      ? 'border-accent-primary bg-accent-primary text-accent-onPrimary font-semibold'
                      : 'border-subtle bg-elevated/80 text-ink-secondary'
                  }`}
                >
                  {secs}s
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Compact Capsule Row */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse rest timer dial' : 'Expand rest timer dial'}
            className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-1.5 text-left active:scale-[0.97] transition-transform duration-150 ease-out"
          >
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
              <svg viewBox="0 0 40 40" className="h-10 w-10 -rotate-90" aria-hidden="true">
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={0.18}
                  strokeWidth="3"
                />
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 16}
                  strokeDashoffset={2 * Math.PI * 16 * (1 - progress)}
                  style={{ transition: 'stroke-dashoffset 300ms linear' }}
                />
              </svg>
              <Timer className="absolute h-4 w-4 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-dot text-2xl leading-none tabular-nums text-ink-primary">
                  {formatClock(remainingSeconds)}
                </span>
                {expanded ? (
                  <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                )}
              </div>
              <p className="text-[11px] text-ink-muted">
                {remainingSeconds === 0 ? 'Set ready' : 'Tap for radial dial'}
              </p>
            </div>
          </button>

          {/* Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustTime(-15)}
              className="min-h-[38px] rounded-xl border border-subtle bg-elevated/80 px-2.5 font-mono text-xs tabular-nums text-ink-secondary active:scale-[0.96] transition-transform duration-150 ease-out"
              aria-label="Subtract 15 seconds"
            >
              -15s
            </button>
            <button
              type="button"
              onClick={() => adjustTime(15)}
              className="min-h-[38px] rounded-xl border border-subtle bg-elevated/80 px-2.5 font-mono text-xs tabular-nums text-ink-secondary active:scale-[0.96] transition-transform duration-150 ease-out"
              aria-label="Add 15 seconds"
            >
              +15s
            </button>
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              aria-label={running ? 'Pause timer' : 'Resume timer'}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-subtle bg-elevated/80 text-ink-primary active:scale-[0.96] transition-transform duration-150 ease-out"
            >
              {running ? (
                <Pause className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute rest chime' : 'Mute rest chime'}
              className="hidden sm:flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-subtle bg-elevated/80 text-ink-secondary active:scale-[0.96] transition-transform duration-150 ease-out"
            >
              {muted ? (
                <VolumeX className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Skip rest timer"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-accent-primary px-2.5 font-sans text-xs font-semibold text-accent-onPrimary active:scale-[0.96] transition-transform duration-150 ease-out"
            >
              <SkipForward className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Skip
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
