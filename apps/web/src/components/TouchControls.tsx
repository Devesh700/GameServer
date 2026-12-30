'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Flame, Octagon, Smartphone, Zap } from 'lucide-react';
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
  const [autoAccel, setAutoAccel] = useState(true);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [gyroReady, setGyroReady] = useState(false);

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
          <div>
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
              className={`relative flex items-center justify-center rounded-full border-2 border-cyan-400/50 bg-slate-950/80 shadow-[0_0_24px_rgba(6,182,212,0.2)] backdrop-blur-md transition-transform duration-75 ${
                isPortrait ? 'h-28 w-28 sm:h-32 sm:w-32' : 'h-24 w-24 sm:h-28 sm:w-28'
              }`}
            >
              <div className="pointer-events-none absolute inset-2 rounded-full border-2 border-slate-700/80" />
              <div className="pointer-events-none absolute h-1.5 w-20 rounded-full bg-slate-700/80" />
              <div className="pointer-events-none absolute top-1/2 h-10 w-1.5 rounded-full bg-slate-700/80" />
              <div className="pointer-events-none absolute top-1.5 h-2.5 w-1.5 rounded-full bg-cyan-400" />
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
            className="flex h-20 w-16 -skew-x-6 flex-col items-center justify-center rounded-xl border border-rose-500/60 bg-slate-900/85 text-rose-400 shadow-lg backdrop-blur-md transition-transform active:scale-95 active:bg-rose-600 active:text-white"
            aria-label="Brake"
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
            onPointerLeave={() => {
              if (!autoAccel) updateState({ throttle: false });
            }}
            onPointerCancel={() => {
              if (!autoAccel) updateState({ throttle: false });
            }}
            className="flex h-24 w-16 -skew-x-6 flex-col items-center justify-center rounded-xl border border-emerald-400/70 bg-gradient-to-t from-emerald-700/90 to-emerald-500/85 text-white shadow-[0_0_20px_rgba(16,185,129,0.35)] backdrop-blur-md transition-transform active:scale-95"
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
