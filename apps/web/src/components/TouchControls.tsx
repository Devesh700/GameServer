'use client';

import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Flame, ArrowUp, Octagon, Wind } from 'lucide-react';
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

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between p-4 sm:p-6 ${
        forceShow ? 'flex' : 'flex md:hidden'
      }`}
    >
      {/* Left: Steering */}
      <div className="pointer-events-auto flex select-none gap-3 touch-none">
        <button
          type="button"
          onPointerDown={() => updateState({ steer: -1 })}
          onPointerUp={() => updateState({ steer: 0 })}
          onPointerLeave={() => updateState({ steer: 0 })}
          onPointerCancel={() => updateState({ steer: 0 })}
          className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-900/75 text-white backdrop-blur-md active:scale-95 active:bg-blue-600/80"
          aria-label="Steer Left"
        >
          <ChevronLeft className="h-8 w-8" />
        </button>
        <button
          type="button"
          onPointerDown={() => updateState({ steer: 1 })}
          onPointerUp={() => updateState({ steer: 0 })}
          onPointerLeave={() => updateState({ steer: 0 })}
          onPointerCancel={() => updateState({ steer: 0 })}
          className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-900/75 text-white backdrop-blur-md active:scale-95 active:bg-blue-600/80"
          aria-label="Steer Right"
        >
          <ChevronRight className="h-8 w-8" />
        </button>
      </div>

      {/* Right: Drift, Brake, Boost, Throttle */}
      <div className="pointer-events-auto flex select-none items-end gap-2.5 touch-none">
        <button
          type="button"
          onPointerDown={() => updateState({ drift: true })}
          onPointerUp={() => updateState({ drift: false })}
          onPointerLeave={() => updateState({ drift: false })}
          onPointerCancel={() => updateState({ drift: false })}
          className="flex h-14 w-14 flex-col items-center justify-center rounded-2xl border border-cyan-500/40 bg-slate-900/75 text-cyan-300 backdrop-blur-md active:scale-95 active:bg-cyan-600/80 active:text-white"
          aria-label="Drift"
        >
          <Wind className="h-5 w-5" />
          <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider">
            Drift
          </span>
        </button>

        <button
          type="button"
          onPointerDown={() => updateState({ brake: true })}
          onPointerUp={() => updateState({ brake: false })}
          onPointerLeave={() => updateState({ brake: false })}
          onPointerCancel={() => updateState({ brake: false })}
          className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/40 bg-slate-900/75 text-red-400 backdrop-blur-md active:scale-95 active:bg-red-600/80 active:text-white"
          aria-label="Brake"
        >
          <Octagon className="h-6 w-6" />
        </button>

        <button
          type="button"
          onPointerDown={() => updateState({ boost: true })}
          onPointerUp={() => updateState({ boost: false })}
          onPointerLeave={() => updateState({ boost: false })}
          onPointerCancel={() => updateState({ boost: false })}
          className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/40 bg-slate-900/75 text-amber-400 backdrop-blur-md active:scale-95 active:bg-amber-500/80 active:text-white"
          aria-label="Boost"
        >
          <Flame className="h-6 w-6" />
        </button>

        <button
          type="button"
          onPointerDown={() => updateState({ throttle: true })}
          onPointerUp={() => updateState({ throttle: false })}
          onPointerLeave={() => updateState({ throttle: false })}
          onPointerCancel={() => updateState({ throttle: false })}
          className="flex h-20 w-16 items-center justify-center rounded-2xl border border-emerald-500/50 bg-emerald-600/75 text-white backdrop-blur-md active:scale-95 active:bg-emerald-500"
          aria-label="Throttle"
        >
          <ArrowUp className="h-8 w-8" />
        </button>
      </div>
    </div>
  );
}
