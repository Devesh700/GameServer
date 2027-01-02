import type { TrackConfig, Vec2 } from '@gamehub/shared';
import type { CarSpec } from '../physics/VehiclePhysics';
import type { TrafficLightNode } from '../track3d';

export interface TrafficVehicle {
  id: string;
  carId: CarSpec['id'];
  displayName: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  targetSpeed: number;
  routeIndex: number;
  waypointIndex: number;
  laneOffset: number; // positive = right-hand lane
  health: number;
  isWrecked: boolean;
  wreckTimer: number;
}

const TRAFFIC_NAMES = [
  'Cruiser',
  'Veloce',
  'NightRun',
  'Strada',
  'CivicAI',
  'MetroCab',
  'Touring'
];

const TRAFFIC_COLORS = [
  '#ef4444',
  '#10b981',
  '#eab308',
  '#64748b',
  '#e2e8f0',
  '#06b6d4',
  '#f97316'
];

const CAR_CLASSES: CarSpec['id'][] = [
  'sedan',
  'suv',
  'sports',
  'sedan',
  'suv',
  'sedan',
  'sedan'
];

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export class TrafficManager {
  readonly vehicles: TrafficVehicle[] = [];
  private track: TrackConfig;
  private readonly routes: Vec2[][] = [];
  private readonly cellSize = 180;
  private readonly grid = new Map<number, TrafficVehicle[]>();
  private readonly cellPool: TrafficVehicle[][] = [];

  constructor(track: TrackConfig, count = 12) {
    this.track = track;
    this.buildRoutes();
    this.spawnInitial(count);
  }

  private buildRoutes(): void {
    this.routes.push(this.track.waypoints);
    const isCity =
      this.track.mapId === 'city-circuit' ||
      this.track.mapId === 'metro-open-world';
    if (!isCity) return;

    const w = this.track.worldWidth;
    const h = this.track.worldHeight;
    const isMetro = this.track.mapId === 'metro-open-world' || w >= 4000;
    const xs = isMetro ? [1200, 2400, 3600] : [780, 1520];
    const zs = isMetro ? [1200, 2400, 3600] : [680, 1180];

    for (const ax of xs) {
      this.routes.push([
        { x: ax, y: 180 },
        { x: ax, y: h - 180 }
      ]);
    }
    for (const az of zs) {
      this.routes.push([
        { x: 180, y: az },
        { x: w - 180, y: az }
      ]);
    }
  }

  private hashCell(cx: number, cy: number): number {
    return ((cx + 512) << 12) | (cy + 512);
  }

  private rebuildSpatialGrid(): void {
    for (const bucket of this.grid.values()) {
      bucket.length = 0;
      this.cellPool.push(bucket);
    }
    this.grid.clear();

    for (const car of this.vehicles) {
      const cx = Math.floor(car.x / this.cellSize);
      const cy = Math.floor(car.y / this.cellSize);
      const key = this.hashCell(cx, cy);
      let bucket = this.grid.get(key);
      if (!bucket) {
        bucket = this.cellPool.pop() ?? [];
        this.grid.set(key, bucket);
      }
      bucket.push(car);
    }
  }

  private recycleAheadOfPlayer(
    car: TrafficVehicle,
    playerX: number,
    playerY: number
  ): void {
    const wps = this.track.waypoints;
    if (wps.length < 2) return;

    // Pick nearest waypoint to player, then jump 2-4 waypoints ahead
    let nearestIdx = 0;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < wps.length; i++) {
      const dx = wps[i].x - playerX;
      const dy = wps[i].y - playerY;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        nearestIdx = i;
      }
    }

    const aheadOffset = 2 + Math.floor(Math.random() * 3);
    const wpIdx = (nearestIdx + aheadOffset) % wps.length;
    const wp = wps[wpIdx];
    const nextWp = wps[(wpIdx + 1) % wps.length];
    const ang = Math.atan2(nextWp.y - wp.y, nextWp.x - wp.x);
    car.angle = ang;
    car.x = wp.x - Math.sin(ang) * car.laneOffset + (Math.random() - 0.5) * 35;
    car.y = wp.y + Math.cos(ang) * car.laneOffset + (Math.random() - 0.5) * 35;
    car.waypointIndex = (wpIdx + 1) % wps.length;
    car.speed = car.targetSpeed;
    car.vx = Math.cos(ang) * car.speed;
    car.vy = Math.sin(ang) * car.speed;
    car.health = 100;
    car.isWrecked = false;
    car.wreckTimer = 0;
  }

  private spawnInitial(count: number): void {
    if (this.routes.length === 0 || this.routes[0].length < 2) return;

    for (let i = 0; i < count; i++) {
      const routeIndex = i % this.routes.length;
      const wps = this.routes[routeIndex];
      const tSlot = ((Math.floor(i / this.routes.length) + 0.5) / Math.max(2, Math.ceil(count / this.routes.length)));
      const wpIdx = Math.floor(tSlot * wps.length) % wps.length;
      const wp = wps[wpIdx];
      const nextWp = wps[(wpIdx + 1) % wps.length];
      const angle = Math.atan2(nextWp.y - wp.y, nextWp.x - wp.x);

      // Spread across opposite lanes (-28 / +28 / +46) so roads aren't single-file
      const laneOffset = i % 3 === 0 ? -28 : i % 2 === 0 ? 26 : 44;
      const rx = -Math.sin(angle);
      const ry = Math.cos(angle);
      const targetSpeed = 120 + (i % 3) * 20;
      const frac = routeIndex > 0 ? (tSlot * 0.75 + 0.1) : 0;

      this.vehicles.push({
        id: `traffic-${i + 1}`,
        carId: CAR_CLASSES[i % CAR_CLASSES.length],
        displayName: TRAFFIC_NAMES[i % TRAFFIC_NAMES.length],
        color: TRAFFIC_COLORS[i % TRAFFIC_COLORS.length],
        x: wp.x + (nextWp.x - wp.x) * frac + rx * laneOffset,
        y: wp.y + (nextWp.y - wp.y) * frac + ry * laneOffset,
        vx: Math.cos(angle) * targetSpeed,
        vy: Math.sin(angle) * targetSpeed,
        angle,
        speed: targetSpeed,
        targetSpeed,
        routeIndex,
        waypointIndex: (wpIdx + 1) % wps.length,
        laneOffset,
        health: 100,
        isWrecked: false,
        wreckTimer: 0
      });
    }
  }

  update(
    dt: number,
    player: { x: number; y: number; vx: number; vy: number; speed: number },
    trafficLights: TrafficLightNode[],
    onWreckSmoke?: (x: number, z: number) => void
  ): void {
    const wps = this.track.waypoints;
    if (wps.length < 2) return;

    this.rebuildSpatialGrid();
    const recycleDistSq = 1350 * 1350;

    for (const car of this.vehicles) {
      const distPlayerSq =
        (car.x - player.x) * (car.x - player.x) +
        (car.y - player.y) * (car.y - player.y);
      if (distPlayerSq > recycleDistSq && !car.isWrecked) {
        this.recycleAheadOfPlayer(car, player.x, player.y);
        continue;
      }

      if (car.isWrecked) {
        car.speed *= Math.exp(-3.5 * dt);
        car.vx *= Math.exp(-3.5 * dt);
        car.vy *= Math.exp(-3.5 * dt);
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        car.wreckTimer -= dt;
        if (Math.random() < 0.35) {
          onWreckSmoke?.(car.x, car.y);
        }
        if (car.wreckTimer <= 0) {
          const routeWps = this.routes[car.routeIndex] ?? wps;
          const wp = routeWps[car.waypointIndex % routeWps.length];
          const nextWp = routeWps[(car.waypointIndex + 1) % routeWps.length];
          const ang = Math.atan2(nextWp.y - wp.y, nextWp.x - wp.x);
          car.angle = ang;
          car.x = wp.x - Math.sin(ang) * car.laneOffset;
          car.y = wp.y + Math.cos(ang) * car.laneOffset;
          car.speed = car.targetSpeed;
          car.vx = Math.cos(ang) * car.speed;
          car.vy = Math.sin(ang) * car.speed;
          car.health = 100;
          car.isWrecked = false;
        }
        continue;
      }

      const routeWps = this.routes[car.routeIndex] ?? wps;
      const wp = routeWps[car.waypointIndex % routeWps.length];
      const nextWp = routeWps[(car.waypointIndex + 1) % routeWps.length];
      const segAngle = Math.atan2(nextWp.y - wp.y, nextWp.x - wp.x);
      const tx = wp.x - Math.sin(segAngle) * car.laneOffset;
      const ty = wp.y + Math.cos(segAngle) * car.laneOffset;

      const dx = tx - car.x;
      const dy = ty - car.y;
      if (dx * dx + dy * dy < 115 * 115) {
        car.waypointIndex = (car.waypointIndex + 1) % routeWps.length;
      }

      const targetAngle = Math.atan2(dy, dx);
      let desiredSpeed = car.targetSpeed;

      // 1. Stop at Red / Amber Traffic Lights ahead
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      for (const tl of trafficLights) {
        if (tl.state === 'red' || tl.state === 'amber') {
          const lx = tl.x - car.x;
          const ly = tl.z - car.y;
          const aheadDist = lx * fx + ly * fy;
          const latDist = Math.abs(-lx * fy + ly * fx);
          if (aheadDist > 25 && aheadDist < 145 && latDist < 85) {
            desiredSpeed = 0;
            break;
          }
        }
      }

      // 2. Yield / slow down for cars ahead in same lane via O(1) spatial hash lookup
      const cx = Math.floor(car.x / this.cellSize);
      const cy = Math.floor(car.y / this.cellSize);
      for (let oxCell = -1; oxCell <= 1; oxCell++) {
        for (let oyCell = -1; oyCell <= 1; oyCell++) {
          const bucket = this.grid.get(this.hashCell(cx + oxCell, cy + oyCell));
          if (!bucket) continue;
          for (const other of bucket) {
            if (other.id === car.id) continue;
            const ox = other.x - car.x;
            const oy = other.y - car.y;
            const ahead = ox * fx + oy * fy;
            const lat = Math.abs(-ox * fy + oy * fx);
            if (ahead > 20 && ahead < 105 && lat < 26) {
              desiredSpeed = Math.min(desiredSpeed, Math.max(0, other.speed * 0.85));
            }
          }
        }
      }

      // 3. React to player (yield/brake if player is directly in front or cutting in)
      const px = player.x - car.x;
      const py = player.y - car.y;
      const playerAhead = px * fx + py * fy;
      const playerLat = -px * fy + py * fx;
      let avoidSteer = 0;
      if (playerAhead > 15 && playerAhead < 130 && Math.abs(playerLat) < 34) {
        desiredSpeed = Math.min(desiredSpeed, 30);
        avoidSteer = playerLat > 0 ? -0.35 : 0.35;
      }

      const diff = normalizeAngle(targetAngle - car.angle) + avoidSteer;
      car.angle = normalizeAngle(
        car.angle + Math.max(-2.6 * dt, Math.min(2.6 * dt, diff * 3.0 * dt))
      );

      const accelRate = desiredSpeed < car.speed ? 260 : 120;
      if (car.speed < desiredSpeed) {
        car.speed = Math.min(desiredSpeed, car.speed + accelRate * dt);
      } else {
        car.speed = Math.max(desiredSpeed, car.speed - accelRate * dt);
      }

      car.vx = Math.cos(car.angle) * car.speed;
      car.vy = Math.sin(car.angle) * car.speed;
      car.x += car.vx * dt;
      car.y += car.vy * dt;
    }

    // Traffic-to-traffic elastic collision via spatial hash grid (no O(N^2))
    const minDist = 38;
    const minDistSq = minDist * minDist;
    for (const a of this.vehicles) {
      const cx = Math.floor(a.x / this.cellSize);
      const cy = Math.floor(a.y / this.cellSize);
      for (let oxCell = -1; oxCell <= 1; oxCell++) {
        for (let oyCell = -1; oyCell <= 1; oyCell++) {
          const bucket = this.grid.get(this.hashCell(cx + oxCell, cy + oyCell));
          if (!bucket) continue;
          for (const b of bucket) {
            if (a.id >= b.id) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 0.0001 && distSq < minDistSq) {
              const dist = Math.sqrt(distSq);
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minDist - dist) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;
              a.speed *= 0.85;
              b.speed *= 0.85;
            }
          }
        }
      }
    }
  }
}

export function getNearestTrackDirection(
  x: number,
  y: number,
  waypoints: Vec2[]
): { tx: number; ty: number; distSq: number } {
  let bestDistSq = Number.POSITIVE_INFINITY;
  let bestTx = 1;
  let bestTy = 0;
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) continue;
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lenSq)
    );
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const dSq = (x - px) * (x - px) + (y - py) * (y - py);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      const len = Math.sqrt(lenSq);
      bestTx = dx / len;
      bestTy = dy / len;
    }
  }
  return { tx: bestTx, ty: bestTy, distSq: bestDistSq };
}
