import { BaseRaceRoom } from './BaseRaceRoom.js';
import type { VehicleSchema } from '../schemas/RaceState.js';

export class CarRaceRoom extends BaseRaceRoom {
  protected readonly gameSlug = 'car-race' as const;

  protected override onAfterVehicleStep(vehicle: VehicleSchema, _dt: number): void {
    const vehicleRadius = 18;
    for (const pad of this.track.boostPads) {
      const dx = vehicle.x - pad.x;
      const dy = vehicle.y - pad.y;
      const hitRadius = pad.radius + vehicleRadius;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        vehicle.boostFuel = Math.min(100, vehicle.boostFuel + 35);
        vehicle.speed = Math.max(
          vehicle.speed,
          this.physics.maxSpeed * this.physics.boostMultiplier
        );
        break;
      }
    }
  }
}
