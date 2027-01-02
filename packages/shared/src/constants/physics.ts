import type { GameSlug } from '../types/game.js';

export const SERVER_TICK_HZ = 20;
export const SERVER_TICK_MS = 1000 / SERVER_TICK_HZ;
export const LAPS_TO_WIN = 3;
export const COUNTDOWN_SECONDS = 3;
export const BOT_FILL_WAIT_MS = 15_000;
export const RECONNECT_GRACE_SECONDS = 10;
export const MAX_INPUT_RATE_PER_SEC = 60;

export interface VehiclePhysicsConfig {
  maxSpeed: number;
  reverseMaxSpeed: number;
  acceleration: number;
  brakeDeceleration: number;
  friction: number;
  turnRateRad: number;
  steerRampRate: number;
  lateralGrip: number;
  driftLateralGrip: number;
  wheelbase: number;
  aeroDragCoeff: number;
  rollingResistance: number;
  maxSteerAngleRad: number;
  weightTransferCoeff: number;
  offTrackMultiplier: number;
  boostMultiplier: number;
  boostDrainPerSec: number;
  boostRegenPerSec: number;
  driftTurnMultiplier: number;
  driftSpeedRetention: number;
  driftNitroGainPerSec: number;
  miniTurboThreshold: number;
  miniTurboBoostMultiplier: number;
}

export const VEHICLE_PHYSICS: Record<GameSlug, VehiclePhysicsConfig> = {
  'car-race': {
    maxSpeed: 320,
    reverseMaxSpeed: 95,
    acceleration: 210,
    brakeDeceleration: 340,
    friction: 95,
    turnRateRad: 1.85,
    steerRampRate: 4.0,
    lateralGrip: 8.5,
    driftLateralGrip: 2.2,
    wheelbase: 28,
    aeroDragCoeff: 0.0011,
    rollingResistance: 26,
    maxSteerAngleRad: 0.16,
    weightTransferCoeff: 0.35,
    offTrackMultiplier: 0.55,
    boostMultiplier: 1.24,
    boostDrainPerSec: 35,
    boostRegenPerSec: 12,
    driftTurnMultiplier: 1.45,
    driftSpeedRetention: 0.92,
    driftNitroGainPerSec: 18,
    miniTurboThreshold: 40,
    miniTurboBoostMultiplier: 1.25
  },
  'motor-race': {
    maxSpeed: 355,
    reverseMaxSpeed: 80,
    acceleration: 245,
    brakeDeceleration: 370,
    friction: 90,
    turnRateRad: 2.15,
    steerRampRate: 4.5,
    lateralGrip: 9.2,
    driftLateralGrip: 2.5,
    wheelbase: 21,
    aeroDragCoeff: 0.0009,
    rollingResistance: 20,
    maxSteerAngleRad: 0.13,
    weightTransferCoeff: 0.42,
    offTrackMultiplier: 0.48,
    boostMultiplier: 1.26,
    boostDrainPerSec: 40,
    boostRegenPerSec: 15,
    driftTurnMultiplier: 1.38,
    driftSpeedRetention: 0.94,
    driftNitroGainPerSec: 22,
    miniTurboThreshold: 35,
    miniTurboBoostMultiplier: 1.3
  }
};

export function speedToKmh(speed: number, slug: GameSlug): number {
  const topKmh = slug === 'motor-race' ? 245 : 220;
  const maxSpeed = VEHICLE_PHYSICS[slug].maxSpeed;
  return Math.round((Math.abs(speed) / maxSpeed) * topKmh);
}

export function getGear(speed: number, maxSpeed: number): number | 'R' {
  if (speed < -5) return 'R';
  const ratio = Math.min(1, Math.abs(speed) / Math.max(1, maxSpeed));
  if (ratio < 0.16) return 1;
  if (ratio < 0.34) return 2;
  if (ratio < 0.52) return 3;
  if (ratio < 0.7) return 4;
  if (ratio < 0.86) return 5;
  return 6;
}
