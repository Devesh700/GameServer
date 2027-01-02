'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Flame,
  Octagon,
  Smartphone,
  Zap
} from 'lucide-react';
import type { PlayerInput } from '@gamehub/shared';
import type { TouchSteeringMode } from '@/games/car-race/settings';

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
  /**
   * User-selected touch steering mode: drag wheel or gyroscope tilt.
   */
  steeringMode?: TouchSteeringMode;
  /**
   * Optional callback to cycle camera mode from touch button.
   */
  onCycleCamera?: () => void;
  /**
   * Optional callback to toggle between wheel & gyro steering.
   */
  onToggleSteeringMode?: () => void;
  /**
   * Optional callback to calibrate gyroscope zero-tilt angle.
   */
  onCalibrateGyro?: () => void;
}

export function TouchControls({
  inputRef,
  onChange,
  forceShow = false,
  steeringMode = 'wheel',
  onCycleCamera,
  onToggleSteeringMode,
  onCalibrateGyro
}: TouchControlsProps) {
  const [autoAccel, setAutoAccel] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [gyroReady, setGyroReady] = useState(false);

  const leftHeldRef = useRef(false);
  const rightHeldRef = useRef(false);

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
    const checkViewport = () => {
      const coarse =
        window.matchMedia('(pointer: coarse)').matches ||
        navigator.maxTouchPoints > 0;
      const portrait =
        window.matchMedia('(orientation: portrait)').matches ||
        window.innerHeight >= window.innerWidth;
      setIsTouchDevice(coarse);
      setIsPortrait(portrait);
      if (coarse && autoAccel) {
        updateState({ throttle: true });
      }
    };
    checkViewport();

    const mq = window.matchMedia('(orientation: portrait)');
    mq.addEventListener?.('change', checkViewport);
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);

    // Check if DeviceOrientation requires explicit permission (iOS 13+)
    const DevOrient =
      typeof window !== 'undefined'
        ? (window.DeviceOrientationEvent as unknown as {
            requestPermission?: () => Promise<'granted' | 'denied'>;
          })
        : undefined;
    if (!DevOrient || typeof DevOrient.requestPermission !== 'function') {
      setGyroReady(true);
    }
    return () => {
      mq.removeEventListener?.('change', checkViewport);
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleEnableGyro() {
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        setGyroReady(res === 'granted');
      } catch {
        setGyroReady(false);
      }
    } else {
      setGyroReady(true);
    }
  }

  function syncArrowSteer() {
    const steer = (rightHeldRef.current ? 1 : 0) - (leftHeldRef.current ? 1 : 0);
    if (localRef.current.steer !== steer) {
      updateState({ steer });
    }
  }

  function handleToggleAutoAccel() {
    const nextAuto = !autoAccel;
    setAutoAccel(nextAuto);
    updateState({ throttle: nextAuto });
  }

  const shouldShow = forceShow || isTouchDevice || isPortrait;

  return (
    <div
      style={{
        paddingBottom: isPortrait
          ? 'max(1rem, env(safe-area-inset-bottom))'
          : 'max(0.55rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))'
      }}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 items-end justify-between pt-1 ${
        isPortrait ? 'sm:p-6' : 'sm:px-5 sm:pb-3'
      } ${shouldShow ? 'flex' : 'hidden'}`}
    >
      {/* Bottom-Left: Steering Wheel (or Gyro) + Boost, Handbrake, Camera (all >= 48px) */}
      <div className="pointer-events-auto flex select-none flex-col items-start gap-2.5 touch-none">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              updateState({ boost: true });
            }}
            onPointerUp={() => updateState({ boost: false })}
            onPointerLeave={() => updateState({ boost: false })}
            onPointerCancel={() => updateState({ boost: false })}
            className="flex h-12 w-12 items-center justify-center rounded-full border border-cyan-400/75 bg-gradient-to-br from-cyan-500/80 to-blue-600/85 text-white shadow-[0_0_16px_rgba(34,211,238,0.4)] active:scale-95"
            aria-label="Boost"
            title="Boost"
          >
            <Flame className="h-5 w-5" />
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              updateState({ drift: true });
            }}
            onPointerUp={() => updateState({ drift: false })}
            onPointerLeave={() => updateState({ drift: false })}
            onPointerCancel={() => updateState({ drift: false })}
            className="flex h-12 min-w-[48px] items-center justify-center rounded-xl border border-amber-400/60 bg-slate-900/85 px-3 text-[10px] font-black uppercase tracking-wider text-amber-300 backdrop-blur-md active:scale-95 active:bg-amber-500 active:text-slate-950"
            aria-label="Handbrake"
          >
            H-Brake
          </button>

          {onCycleCamera && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCycleCamera();
              }}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-900/85 text-cyan-300 backdrop-blur-md active:scale-95"
              aria-label="Switch Camera"
            >
              <Camera className="h-5 w-5" />
            </button>
          )}
        </div>

        {steeringMode === 'gyro' ? (
          <div className="flex flex-col items-start gap-1.5">
            <div className="flex items-center gap-2 rounded-2xl border border-cyan-400/50 bg-slate-950/85 px-3.5 py-2.5 text-cyan-300 shadow-lg backdrop-blur-md">
              <Smartphone className="h-5 w-5" />
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider">
                  Gyro Steer
                </p>
                <p className="text-[9px] text-slate-400">
                  {gyroReady ? 'Tilt phone to steer' : 'Permission required'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {!gyroReady ? (
                <button
                  type="button"
                  onClick={handleEnableGyro}
                  className="min-h-[48px] rounded-xl bg-cyan-500 px-3 text-[10px] font-black uppercase text-slate-950"
                >
                  Enable Gyro
                </button>
              ) : (
                onCalibrateGyro && (
                  <button
                    type="button"
                    onClick={onCalibrateGyro}
                    className="min-h-[48px] rounded-xl border border-cyan-400/60 bg-slate-900/85 px-3 text-[10px] font-black uppercase text-cyan-300"
                  >
                    Calibrate
                  </button>
                )
              )}
              {onToggleSteeringMode && (
                <button
                  type="button"
                  onClick={onToggleSteeringMode}
                  className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-900/85 px-3 text-[10px] font-black uppercase text-slate-300"
                >
                  Use Wheel
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 select-none touch-none">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                leftHeldRef.current = true;
                syncArrowSteer();
              }}
              onPointerUp={() => {
                leftHeldRef.current = false;
                syncArrowSteer();
              }}
              onPointerCancel={() => {
                leftHeldRef.current = false;
                syncArrowSteer();
              }}
              onTouchStart={(e) => {
                e.stopPropagation();
                leftHeldRef.current = true;
                syncArrowSteer();
              }}
              onTouchEnd={() => {
                leftHeldRef.current = false;
                syncArrowSteer();
              }}
              onTouchCancel={() => {
                leftHeldRef.current = false;
                syncArrowSteer();
              }}
              className={`flex items-center justify-center rounded-2xl border border-cyan-400/60 bg-slate-950/65 text-cyan-300 shadow-[0_0_18px_rgba(6,182,212,0.2)] backdrop-blur-md transition-transform active:scale-95 active:bg-cyan-500 active:text-slate-950 select-none touch-none ${
                isPortrait ? 'h-20 w-20' : 'h-16 w-20 sm:h-20 sm:w-20'
              }`}
              aria-label="Steer Left"
            >
              <ChevronLeft className="h-9 w-9" />
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                rightHeldRef.current = true;
                syncArrowSteer();
              }}
              onPointerUp={() => {
                rightHeldRef.current = false;
                syncArrowSteer();
              }}
              onPointerCancel={() => {
                rightHeldRef.current = false;
                syncArrowSteer();
              }}
              onTouchStart={(e) => {
                e.stopPropagation();
                rightHeldRef.current = true;
                syncArrowSteer();
              }}
              onTouchEnd={() => {
                rightHeldRef.current = false;
                syncArrowSteer();
              }}
              onTouchCancel={() => {
                rightHeldRef.current = false;
                syncArrowSteer();
              }}
              className={`flex items-center justify-center rounded-2xl border border-cyan-400/60 bg-slate-950/65 text-cyan-300 shadow-[0_0_18px_rgba(6,182,212,0.2)] backdrop-blur-md transition-transform active:scale-95 active:bg-cyan-500 active:text-slate-950 select-none touch-none ${
                isPortrait ? 'h-20 w-20' : 'h-16 w-20 sm:h-20 sm:w-20'
              }`}
              aria-label="Steer Right"
            >
              <ChevronRight className="h-9 w-9" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom-Right: Auto-Accel Toggle + Large Gas & Brake Pedals */}
      <div className="pointer-events-auto flex select-none flex-col items-end gap-2 touch-none">
        <button
          type="button"
          onClick={handleToggleAutoAccel}
          className={`flex min-h-[48px] items-center gap-1 rounded-full border px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md transition ${
            autoAccel
              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
              : 'border-slate-700 bg-slate-900/80 text-slate-400'
          }`}
        >
          <Zap className="h-3 w-3" />
          Auto {autoAccel ? 'ON' : 'OFF'}
        </button>

        <div className="flex items-end gap-2.5 select-none touch-none">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              updateState({ brake: true });
            }}
            onPointerUp={() => updateState({ brake: false })}
            onPointerCancel={() => updateState({ brake: false })}
            onTouchStart={(e) => {
              e.stopPropagation();
              updateState({ brake: true });
            }}
            onTouchEnd={() => updateState({ brake: false })}
            onTouchCancel={() => updateState({ brake: false })}
            className="flex h-20 w-16 -skew-x-6 flex-col items-center justify-center rounded-xl border border-rose-500/60 bg-slate-900/70 text-rose-400 shadow-lg backdrop-blur-md transition-transform active:scale-95 active:bg-rose-600 active:text-white select-none touch-none"
            aria-label="Brake or Reverse"
          >
            <Octagon className="h-5 w-5 skew-x-6" />
            <span className="mt-1 skew-x-6 text-[9px] font-black uppercase tracking-wider">
              Brake
            </span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              updateState({ throttle: true });
            }}
            onPointerUp={() => {
              if (!autoAccel) updateState({ throttle: false });
            }}
            onPointerCancel={() => {
              if (!autoAccel) updateState({ throttle: false });
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
              updateState({ throttle: true });
            }}
            onTouchEnd={() => {
              if (!autoAccel) updateState({ throttle: false });
            }}
            onTouchCancel={() => {
              if (!autoAccel) updateState({ throttle: false });
            }}
            className="flex h-24 w-16 -skew-x-6 flex-col items-center justify-center rounded-xl border border-emerald-400/70 bg-gradient-to-t from-emerald-700/80 to-emerald-500/75 text-white shadow-[0_0_20px_rgba(16,185,129,0.35)] backdrop-blur-md transition-transform active:scale-95 select-none touch-none"
            aria-label="Gas Pedal"
          >
            <Zap className="h-6 w-6 skew-x-6" />
            <span className="mt-1 skew-x-6 text-[10px] font-black uppercase tracking-wider">
              Gas
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
