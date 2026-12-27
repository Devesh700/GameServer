import { BaseRaceRoom } from './BaseRaceRoom.js';
import type { VehicleSchema } from '../schemas/RaceState.js';

interface Obstacle {
  x: number;
  y: number;
  radius: number;
}

const HIGHWAY_OBSTACLES: Obstacle[] = [
  { x: 580, y: 245, radius: 18 },
  { x: 1120, y: 275, radius: 18 },
  { x: 1405, y: 520, radius: 18 },
  { x: 1100, y: 1005, radius: 18 },
  { x: 560, y: 1035, radius: 18 },
  { x: 215, y: 740, radius: 18 }
];

export class MotorRaceRoom extends BaseRaceRoom {
  protected readonly gameSlug = 'motor-race' as const;
  private obstacleCooldowns = new Map<string, number>();

  protected override onAfterVehicleStep(vehicle: VehicleSchema, _dt: number): void {
    const vehicleRadius = 14;

    // Nitro pickups (reuse boostPads locations on the track)
    for (const pad of this.track.boostPads) {
      const dx = vehicle.x - pad.x;
      const dy = vehicle.y - pad.y;
      const hitRadius = pad.radius + vehicleRadius;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        vehicle.boostFuel = Math.min(100, vehicle.boostFuel + 45);
        vehicle.speed = Math.max(
          vehicle.speed,
          this.physics.maxSpeed * this.physics.boostMultiplier
        );
        break;
      }
    }

    // Highway obstacles apply a brief slowdown with per-vehicle cooldown
    const now = Date.now();
    const lastHit = this.obstacleCooldowns.get(vehicle.sessionId) ?? 0;
    if (now - lastHit < 1200) {
      return;
    }

    for (const obs of HIGHWAY_OBSTACLES) {
      const dx = vehicle.x - obs.x;
      const dy = vehicle.y - obs.y;
      const hitRadius = obs.radius + vehicleRadius;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        this.obstacleCooldowns.set(vehicle.sessionId, now);
        vehicle.speed *= 0.55;
        break;
      }
    }
  }
}
