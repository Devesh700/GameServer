import type { PlayerInput } from '@gamehub/shared';
import type { GameSettings } from '../settings';
import type { TouchInputState } from '../types';

export type UnifiedInput = Omit<PlayerInput, 'seq'>;

export interface InputManagerOptions {
  touchInputRef?: { current: TouchInputState };
  settings: GameSettings;
  onCameraCycle?: () => void;
}

export class InputManager {
  private keys = new Set<string>();
  private touchInputRef?: { current: TouchInputState };
  private settings: GameSettings;
  private onCameraCycle?: () => void;

  private gyroSteer = 0;
  private gyroZeroOffset = 0;
  private lastRawTilt = 0;
  private gyroEnabled = false;
  private prevGamepadCam = false;
  private kbSteerSmoothed = 0;
  private disposed = false;

  constructor(options: InputManagerOptions) {
    this.touchInputRef = options.touchInputRef;
    this.settings = options.settings;
    this.onCameraCycle = options.onCameraCycle;

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('keyup', this.handleKeyUp);
      window.addEventListener('deviceorientation', this.handleDeviceOrientation);
    }
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
    this.gyroEnabled = settings.touchSteeringMode === 'gyro';
  }

  calibrateGyro(): void {
    this.gyroZeroOffset = this.lastRawTilt;
    this.gyroSteer = 0;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    if (code === 'KeyC' && !e.repeat) {
      this.onCameraCycle?.();
    }
    this.keys.add(code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handleDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.gyroEnabled) return;
    // Use gamma in portrait, beta in landscape
    const isPortrait =
      typeof window !== 'undefined' &&
      (window.matchMedia('(orientation: portrait)').matches ||
        window.innerHeight >= window.innerWidth);
    const rawTilt = isPortrait ? (e.gamma ?? 0) : (e.beta ?? 0);
    this.lastRawTilt = rawTilt;
    const adjustedTilt = rawTilt - this.gyroZeroOffset;
    const deadzoneDeg = 3;
    const maxTiltDeg = 32;
    if (Math.abs(adjustedTilt) < deadzoneDeg) {
      this.gyroSteer = 0;
      return;
    }
    const sign = Math.sign(adjustedTilt);
    const norm = Math.min(1, (Math.abs(adjustedTilt) - deadzoneDeg) / (maxTiltDeg - deadzoneDeg));
    this.gyroSteer = sign * norm;
  };

  private sampleGamepad(): {
    throttle: boolean;
    brake: boolean;
    steer: number;
    boost: boolean;
    drift: boolean;
  } | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return null;
    }
    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) return null;

    // Standard mapping: axis 0 = left stick X, button 7 = RT, button 6 = LT,
    // button 0 = A/Cross, button 1 = B/Circle, button 2 = X/Square, button 3 = Y/Triangle,
    // button 4/5 = LB/RB
    const rawAxis = pad.axes[0] ?? 0;
    const deadzone = 0.14;
    const steer =
      Math.abs(rawAxis) < deadzone
        ? 0
        : ((rawAxis - Math.sign(rawAxis) * deadzone) / (1 - deadzone)) * 1;

    const rt = pad.buttons[7]?.value ?? 0;
    const lt = pad.buttons[6]?.value ?? 0;
    const throttle = rt > 0.15 || Boolean(pad.buttons[0]?.pressed);
    const brake = lt > 0.15 || Boolean(pad.buttons[2]?.pressed);
    const boost = Boolean(pad.buttons[1]?.pressed) || Boolean(pad.buttons[5]?.pressed);
    const drift = Boolean(pad.buttons[4]?.pressed);

    const camBtn = Boolean(pad.buttons[3]?.pressed);
    if (camBtn && !this.prevGamepadCam) {
      this.onCameraCycle?.();
    }
    this.prevGamepadCam = camBtn;

    return {
      throttle,
      brake,
      steer: Math.max(-1, Math.min(1, steer)),
      boost,
      drift
    };
  }

  sample(dt: number, lateralSlipRad: number): UnifiedInput {
    const touch = this.touchInputRef?.current;
    const pad = this.sampleGamepad();

    const kbThrottle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const kbBrake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const kbLeft =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const kbRight =
      this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const kbBoost =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyE');
    const kbDrift = this.keys.has('Space');

    // Analog keyboard steering ramp: 0 -> full lock in ~0.25s (4.0/s), return in ~0.20s (5.0/s)
    const kbTarget = (kbRight ? 1 : 0) - (kbLeft ? 1 : 0);
    const rampRate = kbTarget === 0 ? 5.0 : 4.0;
    const step = rampRate * Math.max(0.001, dt);
    const delta = kbTarget - this.kbSteerSmoothed;
    if (Math.abs(delta) <= step) {
      this.kbSteerSmoothed = kbTarget;
    } else {
      this.kbSteerSmoothed += Math.sign(delta) * step;
    }

    const touchSteer =
      this.settings.touchSteeringMode === 'gyro' && Math.abs(this.gyroSteer) > 0.01
        ? this.gyroSteer
        : (touch?.steer ?? 0);

    // Pick strongest active steering source (direct analog for gamepad/touch, ramped analog for keyboard)
    let rawSteer = 0;
    if (Math.abs(this.kbSteerSmoothed) > 0.005) {
      rawSteer = this.kbSteerSmoothed;
    } else if (pad && Math.abs(pad.steer) > 0.01) {
      rawSteer = pad.steer;
    } else if (Math.abs(touchSteer) > 0.01) {
      rawSteer = touchSteer;
    }

    // Progressive steering curve: fine control at small inputs + sensitivity scaling
    const sens = this.settings.steeringSensitivity;
    const curvedSteer =
      Math.sign(rawSteer) *
      Math.min(1, Math.pow(Math.abs(rawSteer), 1.25) * sens);

    // Steering assist counter-steer (speed-dependent lock reduction happens in VehiclePhysicsEngine)
    const assistStrength =
      this.settings.steeringAssist === 'high'
        ? 0.55
        : this.settings.steeringAssist === 'medium'
          ? 0.3
          : 0.1;

    const counterSteer =
      Math.abs(lateralSlipRad) > 0.08
        ? Math.max(-0.4, Math.min(0.4, -lateralSlipRad * assistStrength))
        : 0;

    const finalSteer = Math.max(-1, Math.min(1, curvedSteer + counterSteer));

    const throttle = Boolean(kbThrottle || pad?.throttle || touch?.throttle);
    const brake = Boolean(kbBrake || pad?.brake || touch?.brake);
    const boost = Boolean(kbBoost || pad?.boost || touch?.boost);
    const drift = Boolean(
      kbDrift || pad?.drift || touch?.drift || (brake && Math.abs(rawSteer) > 0.18)
    );

    return {
      throttle,
      brake,
      steer: Number(finalSteer.toFixed(3)),
      boost,
      drift
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
      window.removeEventListener('keyup', this.handleKeyUp);
      window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
    }
  }
}
