'use client';

import { useEffect, useRef, useState } from 'react';
import { Flame, Octagon, Zap } from 'lucide-react';
import type { PlayerInput } from '@gamehub/shared';

export type TouchInputState = Omit<PlayerInput, 'seq'>;

interface TouchControlsProps {
  /**
   * Mutable ref updated directly on touch events to avoid 60 FPS React re-renders.
   */
  inputRef?: { current: TouchInputState };
  /**
   * Optional callback invoked whenever touch state changes.
   */
  onChange?: (state: TouchInputState) => void;
  /**
   * Force visibility on desktop viewports for testing.
   */
  forceShow?: boolean;
}

export function TouchControls({
  inputRef,
  onChange,
  forceShow = false
}: TouchControlsProps) {
  const [autoAccel, setAutoAccel] = useState(true);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const wheelRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const localRef = useRef<TouchInputState>({
    throttle: false,
    brake: false,
    steer: 0,
    boost: false,
    drift: false
  });

  function updateState(patch: Partial<TouchInputState>) {
    const next: TouchInputState = { ...localRef.current, ...patch };
    localRef.current = next;
    if (inputRef) {
      inputRef.current = next;
    }
    onChange?.(next);
  }

  useEffect(() => {
    const coarse =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches ||
        (navigator.maxTouchPoints > 0 && window.innerWidth < 768));
    setIsTouchDevice(coarse);
    if (coarse && autoAccel) {
      updateState({ throttle: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyWheelVisual(normX: number) {
    if (wheelRef.current) {
      wheelRef.current.style.transform = `rotate(${normX * 42}deg)`;
    }
    if (knobRef.current) {
      knobRef.current.style.transform = `translate(${normX * 26}px, 0px)`;
    }
  }

  function handleSteerFromPointer(clientX: number) {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const radius = Math.max(24, rect.width / 2);
    const norm = Math.max(-1, Math.min(1, (clientX - centerX) / radius));
    const deadzone = 0.12;
    const rawSteer =
      Math.abs(norm) < deadzone
        ? 0
        : (norm - Math.sign(norm) * deadzone) / (1 - deadzone);
    const steer = Number(
      Math.max(-1, Math.min(1, rawSteer)).toFixed(3)
    ) as TouchInputState['steer'];

    applyWheelVisual(norm);

    if (isTouchDevice && autoAccel && !localRef.current.throttle) {
      updateState({ steer, throttle: true });
    } else if (localRef.current.steer !== steer) {
      updateState({ steer });
    }
  }

  function resetSteer() {
    activePointerIdRef.current = null;
    applyWheelVisual(0);
    updateState({ steer: 0 });
  }

  function handleToggleAutoAccel() {
    const nextAuto = !autoAccel;
    setAutoAccel(nextAuto);
    updateState({ throttle: nextAuto });
  }

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 pb-4 pt-2 sm:p-6 ${
        forceShow ? 'flex' : 'flex md:hidden'
      }`}
    >
      {/* Bottom-Left: Circular Steering Wheel Control */}
      <div className="pointer-events-auto relative select-none touch-none">
        <div
          ref={wheelRef}
          onPointerDown={(e) => {
            e.stopPropagation();
            activePointerIdRef.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            handleSteerFromPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            handleSteerFromPointer(e.clientX);
          }}
          onPointerUp={(e) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            e.stopPropagation();
            resetSteer();
          }}
          onPointerCancel={(e) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            resetSteer();
          }}
          role="slider"
          aria-label="Circular Steering Wheel"
          aria-valuemin={-1}
          aria-valuemax={1}
          aria-valuenow={0}
          className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-cyan-400/50 bg-slate-950/80 shadow-[0_0_24px_rgba(6,182,212,0.2)] backdrop-blur-md transition-transform duration-75 sm:h-32 sm:w-32"
        >
          {/* Steering wheel rim & spokes */}
          <div className="pointer-events-none absolute inset-2 rounded-full border-2 border-slate-700/80" />
          <div className="pointer-events-none absolute h-1.5 w-20 rounded-full bg-slate-700/80" />
          <div className="pointer-events-none absolute top-1/2 h-10 w-1.5 rounded-full bg-slate-700/80" />
          <div className="pointer-events-none absolute top-1.5 h-2.5 w-1.5 rounded-full bg-cyan-400" />

          {/* Center hub / thumb indicator */}
          <div
            ref={knobRef}
            className="pointer-events-none flex h-9 w-9 items-center justify-center rounded-full border border-cyan-300/70 bg-slate-900 shadow-inner transition-transform duration-75"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
          </div>
        </div>
        <p className="mt-1 text-center text-[9px] font-bold uppercase tracking-widest text-slate-400">
          Steer
        </p>
      </div>

      {/* Bottom-Right: Auto-Accel Toggle + Brake Pedal (triggers Drift on steer) + Nitro */}
      <div className="pointer-events-auto flex select-none flex-col items-end gap-2 touch-none">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleAutoAccel}
            className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md transition ${
              autoAccel
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                : 'border-slate-700 bg-slate-900/80 text-slate-400'
            }`}
          >
            <Zap className="h-3 w-3" />
            Auto {autoAccel ? 'ON' : 'OFF'}
          </button>

          {!autoAccel && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                updateState({ throttle: true });
              }}
              onPointerUp={() => updateState({ throttle: false })}
              onPointerLeave={() => updateState({ throttle: false })}
              onPointerCancel={() => updateState({ throttle: false })}
              className="rounded-xl border border-emerald-500/60 bg-emerald-600/85 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white active:scale-95"
            >
              Gas
            </button>
          )}
        </div>

        <div className="flex items-end gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              updateState({ brake: true });
            }}
            onPointerUp={() => updateState({ brake: false })}
            onPointerLeave={() => updateState({ brake: false })}
            onPointerCancel={() => updateState({ brake: false })}
            className="flex h-16 w-16 -skew-x-6 flex-col items-center justify-center rounded-xl border border-rose-500/60 bg-slate-900/85 text-rose-400 shadow-lg backdrop-blur-md transition-transform active:scale-95 active:bg-rose-600 active:text-white sm:h-16 sm:w-20"
            aria-label="Brake"
          >
            <Octagon className="h-5 w-5 skew-x-6" />
            <span className="mt-0.5 skew-x-6 text-[9px] font-black uppercase tracking-wider">
              Brake
            </span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              updateState({ boost: true });
            }}
            onPointerUp={() => updateState({ boost: false })}
            onPointerLeave={() => updateState({ boost: false })}
            onPointerCancel={() => updateState({ boost: false })}
            className="flex h-18 w-18 flex-col items-center justify-center rounded-full border-2 border-cyan-400/80 bg-gradient-to-br from-cyan-500/80 via-blue-600/85 to-fuchsia-600/80 text-white shadow-[0_0_24px_rgba(34,211,238,0.45)] backdrop-blur-md transition-transform active:scale-95 sm:h-20 sm:w-20"
            aria-label="Nitro"
          >
            <Flame className="h-6 w-6" />
            <span className="text-[9px] font-black uppercase tracking-widest">
              Nitro
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
