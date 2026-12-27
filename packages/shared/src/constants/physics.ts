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
  offTrackMultiplier: number;
  boostMultiplier: number;
  boostDrainPerSec: number;
  boostRegenPerSec: number;
}

export const VEHICLE_PHYSICS: Record<GameSlug, VehiclePhysicsConfig> = {
  'car-race': {
    maxSpeed: 420,
    reverseMaxSpeed: 140,
    acceleration: 340,
    brakeDeceleration: 480,
    friction: 160,
    turnRateRad: 3.1,
    offTrackMultiplier: 0.55,
    boostMultiplier: 1.38,
    boostDrainPerSec: 35,
    boostRegenPerSec: 12
  },
  'motor-race': {
    maxSpeed: 500,
    reverseMaxSpeed: 110,
    acceleration: 430,
    brakeDeceleration: 540,
    friction: 140,
    turnRateRad: 3.7,
    offTrackMultiplier: 0.48,
    boostMultiplier: 1.45,
    boostDrainPerSec: 40,
    boostRegenPerSec: 15
  }
};
