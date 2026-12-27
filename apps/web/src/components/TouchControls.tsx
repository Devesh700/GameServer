'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, Octagon, Zap } from 'lucide-react';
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

  function handleToggleAutoAccel() {
    const nextAuto = !autoAccel;
    setAutoAccel(nextAuto);
    updateState({ throttle: nextAuto });
  }

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between p-4 sm:p-6 ${
        forceShow ? 'flex' : 'flex md:hidden'
      }`}
    >
      {/* Bottom-Left: Angled Asphalt Steering Buttons */}
      <div className="pointer-events-auto flex select-none gap-2.5 touch-none">
        <button
          type="button"
          onPointerDown={() => {
            if (isTouchDevice && autoAccel && !localRef.current.throttle) {
              updateState({ steer: -1, throttle: true });
            } else {
              updateState({ steer: -1 });
            }
          }}
          onPointerUp={() => updateState({ steer: 0 })}
          onPointerLeave={() => updateState({ steer: 0 })}
          onPointerCancel={() => updateState({ steer: 0 })}
          className="flex h-16 w-20 -skew-x-12 items-center justify-center rounded-xl border border-slate-600/70 bg-slate-900/80 text-white shadow-lg backdrop-blur-md transition-transform active:scale-95 active:border-cyan-400 active:bg-cyan-600/80"
          aria-label="Steer Left"
        >
          <ChevronLeft className="h-9 w-9 skew-x-12" />
        </button>
        <button
          type="button"
          onPointerDown={() => {
            if (isTouchDevice && autoAccel && !localRef.current.throttle) {
              updateState({ steer: 1, throttle: true });
            } else {
              updateState({ steer: 1 });
            }
          }}
          onPointerUp={() => updateState({ steer: 0 })}
          onPointerLeave={() => updateState({ steer: 0 })}
          onPointerCancel={() => updateState({ steer: 0 })}
          className="flex h-16 w-20 -skew-x-12 items-center justify-center rounded-xl border border-slate-600/70 bg-slate-900/80 text-white shadow-lg backdrop-blur-md transition-transform active:scale-95 active:border-cyan-400 active:bg-cyan-600/80"
          aria-label="Steer Right"
        >
          <ChevronRight className="h-9 w-9 skew-x-12" />
        </button>
      </div>

      {/* Bottom-Right: Auto-Accel Toggle + Brake/Drift Pedal + Glowing Nitro */}
      <div className="pointer-events-auto flex select-none flex-col items-end gap-2.5 touch-none">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleAutoAccel}
            className={`flex items-center gap-1 rounded-full border px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md transition ${
              autoAccel
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                : 'border-slate-700 bg-slate-900/80 text-slate-400'
            }`}
          >
            <Zap className="h-3 w-3" />
            Auto-Accel {autoAccel ? 'ON' : 'OFF'}
          </button>

          {!autoAccel && (
            <button
              type="button"
              onPointerDown={() => updateState({ throttle: true })}
              onPointerUp={() => updateState({ throttle: false })}
              onPointerLeave={() => updateState({ throttle: false })}
              onPointerCancel={() => updateState({ throttle: false })}
              className="rounded-xl border border-emerald-500/60 bg-emerald-600/80 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white active:scale-95"
            >
              Gas
            </button>
          )}
        </div>

        <div className="flex items-end gap-3">
          <button
            type="button"
            onPointerDown={() => updateState({ brake: true, drift: true })}
            onPointerUp={() => updateState({ brake: false, drift: false })}
            onPointerLeave={() => updateState({ brake: false, drift: false })}
            onPointerCancel={() => updateState({ brake: false, drift: false })}
            className="flex h-16 w-20 -skew-x-12 flex-col items-center justify-center rounded-xl border border-rose-500/60 bg-slate-900/85 text-rose-400 shadow-lg backdrop-blur-md transition-transform active:scale-95 active:bg-rose-600 active:text-white"
            aria-label="Brake and Drift"
          >
            <Octagon className="h-6 w-6 skew-x-12" />
            <span className="mt-0.5 skew-x-12 text-[9px] font-black uppercase tracking-wider">
              Drift
            </span>
          </button>

          <button
            type="button"
            onPointerDown={() => updateState({ boost: true })}
            onPointerUp={() => updateState({ boost: false })}
            onPointerLeave={() => updateState({ boost: false })}
            onPointerCancel={() => updateState({ boost: false })}
            className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-cyan-400/80 bg-gradient-to-br from-cyan-500/80 via-blue-600/85 to-fuchsia-600/80 text-white shadow-[0_0_24px_rgba(34,211,238,0.45)] backdrop-blur-md transition-transform active:scale-95"
            aria-label="Nitro"
          >
            <Flame className="h-7 w-7" />
            <span className="text-[10px] font-black uppercase tracking-widest">
              Nitro
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
