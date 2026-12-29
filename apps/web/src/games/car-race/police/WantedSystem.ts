import type { MapId, TrackConfig } from '@gamehub/shared';
import type { TrafficLightNode } from '../track3d';
import { getNearestTrackDirection } from '../ai/TrafficManager';

export type ViolationType =
  | 'speeding'
  | 'red_light'
  | 'wrong_way'
  | 'shoulder'
  | 'hit_civilian'
  | 'hit_barrier'
  | 'reckless';

export interface ViolationEvent {
  id: number;
  type: ViolationType;
  title: string;
  heatAdded: number;
  stars: number;
}

export class WantedSystem {
  private heat = 0;
  private stars = 0;
  private nextViolationId = 1;
  private cooldowns = new Map<ViolationType, number>();

  private speedingDuration = 0;
  private wrongWayDuration = 0;
  private shoulderDuration = 0;
  private recklessDuration = 0;
  private crossedRedLights = new Set<number>();

  private lastViolation: ViolationEvent | null = null;
  private violationBannerTimer = 0;

  getStars(): number {
    return this.stars;
  }

  getHeat(): number {
    return this.heat;
  }

  getActiveViolationBanner(): ViolationEvent | null {
    return this.violationBannerTimer > 0 ? this.lastViolation : null;
  }

  reset(): void {
    this.heat = 0;
    this.stars = 0;
    this.cooldowns.clear();
    this.speedingDuration = 0;
    this.wrongWayDuration = 0;
    this.shoulderDuration = 0;
    this.recklessDuration = 0;
    this.crossedRedLights.clear();
    this.lastViolation = null;
    this.violationBannerTimer = 0;
  }

  addCrime(type: ViolationType, title: string, heatAmount: number, cooldownSec = 4.0): void {
    const cd = this.cooldowns.get(type) ?? 0;
    if (cd > 0) return;

    this.cooldowns.set(type, cooldownSec);
    this.heat = Math.min(500, this.heat + heatAmount);
    this.stars = this.computeStarsFromHeat(this.heat);

    this.lastViolation = {
      id: this.nextViolationId++,
      type,
      title,
      heatAdded: heatAmount,
      stars: this.stars
    };
    this.violationBannerTimer = 3.2;
  }

  reduceHeat(amount: number): void {
    this.heat = Math.max(0, this.heat - amount);
    this.stars = this.computeStarsFromHeat(this.heat);
  }

  private computeStarsFromHeat(heat: number): number {
    if (heat >= 360) return 5;
    if (heat >= 240) return 4;
    if (heat >= 145) return 3;
    if (heat >= 70) return 2;
    if (heat >= 20) return 1;
    return 0;
  }

  update(
    dt: number,
    player: {
      x: number;
      y: number;
      angle: number;
      kmh: number;
      isDrifting: boolean;
      onTrack: boolean;
    },
    track: TrackConfig,
    mapId: MapId,
    trafficLights: TrafficLightNode[]
  ): void {
    if (this.violationBannerTimer > 0) {
      this.violationBannerTimer = Math.max(0, this.violationBannerTimer - dt);
    }

    for (const [k, v] of this.cooldowns.entries()) {
      if (v <= dt) this.cooldowns.delete(k);
      else this.cooldowns.set(k, v - dt);
    }

    // 1. Speeding check
    const speedLimit = mapId === 'city-circuit' ? 115 : 150;
    if (player.kmh > speedLimit) {
      this.speedingDuration += dt;
      if (this.speedingDuration >= 1.6) {
        this.speedingDuration = 0;
        this.addCrime(
          'speeding',
          `SPEEDING (${Math.round(player.kmh)} KM/H)`,
          25,
          6.5
        );
      }
    } else {
      this.speedingDuration = Math.max(0, this.speedingDuration - dt * 2);
    }

    // 2. Wrong-way driving check
    const { tx, ty } = getNearestTrackDirection(
      player.x,
      player.y,
      track.waypoints
    );
    const fx = Math.cos(player.angle);
    const fy = Math.sin(player.angle);
    const dot = fx * tx + fy * ty;
    if (player.kmh > 30 && dot < -0.35) {
      this.wrongWayDuration += dt;
      if (this.wrongWayDuration >= 1.2) {
        this.wrongWayDuration = 0;
        this.addCrime('wrong_way', 'WRONG-WAY DRIVING', 35, 6.0);
      }
    } else {
      this.wrongWayDuration = Math.max(0, this.wrongWayDuration - dt * 2);
    }

    // 3. Driving on shoulder / off-road
    if (!player.onTrack && player.kmh > 45) {
      this.shoulderDuration += dt;
      if (this.shoulderDuration >= 1.5) {
        this.shoulderDuration = 0;
        this.addCrime('shoulder', 'OFF-ROAD / SHOULDER DRIVING', 22, 6.5);
      }
    } else {
      this.shoulderDuration = Math.max(0, this.shoulderDuration - dt * 2);
    }

    // 4. Reckless driving (high-speed sustained drifting)
    if (player.isDrifting && player.kmh > 90) {
      this.recklessDuration += dt;
      if (this.recklessDuration >= 1.4) {
        this.recklessDuration = 0;
        this.addCrime('reckless', 'RECKLESS DRIVING', 32, 6.0);
      }
    } else {
      this.recklessDuration = Math.max(0, this.recklessDuration - dt * 1.5);
    }

    // 5. Running a Red Light (City Circuit)
    trafficLights.forEach((tl, idx) => {
      const dist = Math.hypot(player.x - tl.x, player.y - tl.z);
      if (dist < 48 && player.kmh > 25) {
        if (tl.state === 'red' && !this.crossedRedLights.has(idx)) {
          this.crossedRedLights.add(idx);
          this.addCrime('red_light', 'RUNNING A RED LIGHT', 45, 5.0);
        }
      } else if (dist > 95) {
        this.crossedRedLights.delete(idx);
      }
    });
  }
}
