import * as THREE from 'three';
import type { TrackConfig } from '@gamehub/shared';
import { createCarMesh3D, type CarMesh3D } from '../carMesh3d';

export type PoliceRole =
  | 'pursue'
  | 'flank_left'
  | 'flank_right'
  | 'box_front'
  | 'ram'
  | 'roadblock';

export interface PoliceUnit {
  id: string;
  active: boolean;
  role: PoliceRole;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  health: number;
  isWrecked: boolean;
  wreckTimer: number;
  mesh: CarMesh3D;
}

export interface SpikeStrip {
  id: string;
  x: number;
  z: number;
  angle: number;
  mesh: THREE.Group;
  triggered: boolean;
  ttl: number;
}

export interface PoliceUpdateResult {
  evadeProgress: number; // 0..1
  bustProgress: number; // 0..1
  isBusted: boolean;
  evaded: boolean;
  hitSpikeStrip: boolean;
  radioChatter: string | null;
  policeDamagedDelta: number;
}

export const MAX_POLICE_UNITS = 10;
const SPAWN_COOLDOWN_SEC = 1.5;

const POLICE_COUNT_BY_STAR: readonly number[] = [0, 2, 3, 5, 7, 10];

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function getTargetPoliceCount(stars: number, qualityCap = MAX_POLICE_UNITS): number {
  const clampedStars = Math.max(0, Math.min(5, Math.floor(stars)));
  const raw = POLICE_COUNT_BY_STAR[clampedStars] ?? 0;
  return Math.min(MAX_POLICE_UNITS, qualityCap, raw);
}

export class PoliceAIManager {
  // Pre-allocated fixed-cap pool of police units (never exceeds MAX_POLICE_UNITS = 10)
  readonly units: PoliceUnit[] = [];
  readonly spikeStrips: SpikeStrip[] = [];
  private readonly scene: THREE.Scene;
  private readonly track: TrackConfig;

  private nextSpikeId = 1;
  private prevStars = 0;
  private qualityCap = MAX_POLICE_UNITS;

  private spawnCooldown = 0;
  private evadeTimer = 0;
  private bustTimer = 0;
  private isBusted = false;
  private roadblockCooldown = 0;
  private spikeCooldown = 0;

  private radioChatter: string | null = null;
  private radioTimer = 0;

  // Helicopter 3D group (active at 4+ stars)
  private heliGroup: THREE.Group | null = null;
  private heliRotor: THREE.Mesh | null = null;
  private heliX = 0;
  private heliZ = 0;

  constructor(scene: THREE.Scene, track: TrackConfig) {
    this.scene = scene;
    this.track = track;
  }

  setQualityCap(cap: number): void {
    this.qualityCap = Math.max(1, Math.min(MAX_POLICE_UNITS, cap));
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.units.length; i++) {
      if (this.units[i].active) count++;
    }
    return count;
  }

  getActiveNonWreckedCount(): number {
    let count = 0;
    for (let i = 0; i < this.units.length; i++) {
      if (this.units[i].active && !this.units[i].isWrecked) count++;
    }
    return count;
  }

  private setChatter(msg: string): void {
    this.radioChatter = msg;
    this.radioTimer = 4.2;
  }

  private acquirePoolUnit(
    role: PoliceRole,
    x: number,
    y: number,
    angle: number,
    speed: number
  ): PoliceUnit | null {
    // 1. Try to reuse an inactive pooled unit first
    let unit: PoliceUnit | undefined;
    for (let i = 0; i < this.units.length; i++) {
      if (!this.units[i].active) {
        unit = this.units[i];
        break;
      }
    }

    // 2. Otherwise allocate only up to hard cap MAX_POLICE_UNITS (10)
    if (!unit) {
      if (this.units.length >= MAX_POLICE_UNITS) {
        return null;
      }
      const idx = this.units.length + 1;
      const mesh = createCarMesh3D(`Unit ${idx}`, '#0f172a', false, 'police');
      this.scene.add(mesh.root);
      unit = {
        id: `police-${idx}`,
        active: false,
        role,
        x,
        y,
        vx: 0,
        vy: 0,
        angle,
        speed,
        health: 100,
        isWrecked: false,
        wreckTimer: 0,
        mesh
      };
      this.units.push(unit);
    }

    unit.active = true;
    unit.role = role;
    unit.x = x;
    unit.y = y;
    unit.angle = angle;
    unit.speed = speed;
    unit.vx = Math.cos(angle) * speed;
    unit.vy = Math.sin(angle) * speed;
    unit.health = 100;
    unit.isWrecked = false;
    unit.wreckTimer = 0;
    unit.mesh.applyDamage(1);
    unit.mesh.root.position.set(x, 0, y);
    unit.mesh.root.rotation.y = -angle;
    unit.mesh.root.visible = true;
    return unit;
  }

  private spawnAheadSpot(
    player: { x: number; y: number; angle: number },
    distAhead: number,
    latOffset = 0
  ): { x: number; y: number; angle: number } {
    const fx = Math.cos(player.angle);
    const fy = Math.sin(player.angle);
    const rx = -fy;
    const ry = fx;
    return {
      x: Math.max(40, Math.min(this.track.worldWidth - 40, player.x + fx * distAhead + rx * latOffset)),
      y: Math.max(40, Math.min(this.track.worldHeight - 40, player.y + fy * distAhead + ry * latOffset)),
      angle: player.angle
    };
  }

  private deployRoadblock(player: { x: number; y: number; angle: number }): void {
    const activeNow = this.getActiveCount();
    if (activeNow >= Math.min(MAX_POLICE_UNITS, this.qualityCap)) return;

    const spot = this.spawnAheadSpot(player, 340, 0);
    const perpAngle = normalizeAngle(player.angle + Math.PI / 2);
    const rx = -Math.sin(player.angle);
    const ry = Math.cos(player.angle);

    this.acquirePoolUnit('roadblock', spot.x - rx * 28, spot.y - ry * 28, perpAngle, 0);
    if (this.getActiveCount() < Math.min(MAX_POLICE_UNITS, this.qualityCap)) {
      this.acquirePoolUnit('roadblock', spot.x + rx * 28, spot.y + ry * 28, perpAngle, 0);
    }
    this.setChatter('DISPATCH: Roadblock deployed ahead of suspect!');
  }

  private deploySpikeStrip(player: { x: number; y: number; angle: number }): void {
    const spot = this.spawnAheadSpot(player, 270, 0);
    const stripGroup = new THREE.Group();
    stripGroup.position.set(spot.x, 0.2, spot.y);
    stripGroup.rotation.y = -spot.angle;

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(5, 0.4, 58),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 })
    );
    stripGroup.add(base);

    const spikeGeo = new THREE.ConeGeometry(0.9, 2.2, 4);
    const spikeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.9,
      roughness: 0.2
    });
    for (let s = -24; s <= 24; s += 6) {
      const sp = new THREE.Mesh(spikeGeo, spikeMat);
      sp.position.set(0, 1.1, s);
      stripGroup.add(sp);
    }

    this.scene.add(stripGroup);
    this.spikeStrips.push({
      id: `spike-${this.nextSpikeId++}`,
      x: spot.x,
      z: spot.y,
      angle: spot.angle,
      mesh: stripGroup,
      triggered: false,
      ttl: 16
    });
    this.setChatter('DISPATCH: Spike strip armed on the road!');
  }

  private ensureHelicopter(active: boolean, player: { x: number; y: number }, dt: number): void {
    if (!active) {
      if (this.heliGroup) {
        this.heliGroup.visible = false;
      }
      return;
    }

    if (!this.heliGroup) {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.7,
        roughness: 0.3
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        metalness: 0.9,
        roughness: 0.15
      });

      const fuse = new THREE.Mesh(new THREE.BoxGeometry(22, 9, 10), bodyMat);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 8.5), glassMat);
      canopy.position.set(9, -1, 0);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(22, 3.2, 2.8), bodyMat);
      tail.position.set(-20, 1.5, 0);
      const rotor = new THREE.Mesh(
        new THREE.BoxGeometry(44, 0.6, 2.5),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8 })
      );
      rotor.position.set(0, 6.2, 0);

      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(42, 115, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      cone.position.set(0, -58, 0);

      g.add(fuse, canopy, tail, rotor, cone);
      this.heliX = player.x;
      this.heliZ = player.y;
      g.position.set(this.heliX, 115, this.heliZ);
      this.scene.add(g);
      this.heliGroup = g;
      this.heliRotor = rotor;
      this.setChatter('DISPATCH: Air Support Chopper-1 tracking suspect!');
    }

    if (!this.heliGroup.visible) {
      this.heliGroup.visible = true;
      this.heliX = player.x;
      this.heliZ = player.y;
      this.setChatter('DISPATCH: Air Support Chopper-1 tracking suspect!');
    }

    this.heliX += (player.x - this.heliX) * Math.min(1, 2.4 * dt);
    this.heliZ += (player.y - this.heliZ) * Math.min(1, 2.4 * dt);
    this.heliGroup.position.set(this.heliX, 115, this.heliZ);
    if (this.heliRotor) {
      this.heliRotor.rotation.y += 22 * dt;
    }
  }

  update(
    dt: number,
    stars: number,
    elapsedTime: number,
    player: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      angle: number;
      speed: number;
      kmh: number;
      health: number;
      isWrecked: boolean;
    },
    onImpactSound?: (force: number) => void,
    onSparks?: (x: number, z: number) => void
  ): PoliceUpdateResult {
    if (this.radioTimer > 0) {
      this.radioTimer = Math.max(0, this.radioTimer - dt);
      if (this.radioTimer === 0) this.radioChatter = null;
    }

    if (stars > this.prevStars) {
      this.setChatter(
        stars === 1
          ? 'DISPATCH: Units responding to moving violation!'
          : `DISPATCH: Wanted level escalated to ${stars} STARS!`
      );
    }
    this.prevStars = stars;

    const targetCount = getTargetPoliceCount(stars, this.qualityCap);
    this.spawnCooldown = Math.max(0, this.spawnCooldown - dt);
    this.roadblockCooldown = Math.max(0, this.roadblockCooldown - dt);
    this.spikeCooldown = Math.max(0, this.spikeCooldown - dt);

    // Recycle wrecked units after 8 seconds back into the pool
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.active && u.isWrecked) {
        u.wreckTimer -= dt;
        if (u.wreckTimer <= 0) {
          u.active = false;
          u.mesh.root.visible = false;
        }
      }
    }

    // Rate-limited queued spawning: at most ONE unit per SPAWN_COOLDOWN_SEC (1.5s), never exceeding targetCount or MAX_POLICE_UNITS (10)
    const activeAlive = this.getActiveNonWreckedCount();
    const activeTotal = this.getActiveCount();
    if (
      stars > 0 &&
      activeAlive < targetCount &&
      activeTotal < MAX_POLICE_UNITS &&
      this.spawnCooldown <= 0
    ) {
      this.spawnCooldown = SPAWN_COOLDOWN_SEC;
      const roles: PoliceRole[] = [
        'pursue',
        'flank_left',
        'flank_right',
        'box_front',
        'ram'
      ];
      const idx = activeTotal;
      const role = roles[idx % roles.length];
      const backDist = 175 + (idx % 3) * 65;
      const lat = ((idx % 3) - 1) * 32;
      const fx = Math.cos(player.angle);
      const fy = Math.sin(player.angle);
      const rx = -fy;
      const ry = fx;
      const sx = Math.max(40, Math.min(this.track.worldWidth - 40, player.x - fx * backDist + rx * lat));
      const sy = Math.max(40, Math.min(this.track.worldHeight - 40, player.y - fy * backDist + ry * lat));
      this.acquirePoolUnit(
        role,
        sx,
        sy,
        player.angle,
        Math.max(180, Math.abs(player.speed) * 0.9)
      );
    }

    // Hide all units if stars dropped to 0
    if (stars === 0 && activeTotal > 0) {
      this.deactivateAll();
    }

    // Roadblocks & Spike strips at 3+ stars (respecting hard cap)
    if (stars >= 3 && player.kmh > 60) {
      if (this.roadblockCooldown <= 0 && this.getActiveCount() < Math.min(targetCount, MAX_POLICE_UNITS)) {
        this.roadblockCooldown = 22;
        this.deployRoadblock(player);
      }
      if (this.spikeCooldown <= 0 && this.spikeStrips.length < 2) {
        this.spikeCooldown = 16;
        this.deploySpikeStrip(player);
      }
    }

    // Helicopter at 4+ stars
    this.ensureHelicopter(stars >= 4, player, dt);

    // Update spike strips & check hit
    let hitSpikeStrip = false;
    for (let i = this.spikeStrips.length - 1; i >= 0; i--) {
      const st = this.spikeStrips[i];
      st.ttl -= dt;
      if (!st.triggered && Math.hypot(player.x - st.x, player.y - st.z) < 34) {
        st.triggered = true;
        hitSpikeStrip = true;
        onImpactSound?.(0.7);
        onSparks?.(st.x, st.z);
        this.setChatter('DISPATCH: Suspect hit spike strip!');
      }
      if (st.ttl <= 0 || (st.triggered && st.ttl < 12)) {
        this.scene.remove(st.mesh);
        st.mesh.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else o.material.dispose();
          }
        });
        this.spikeStrips.splice(i, 1);
      }
    }

    // Update each active police unit
    let closestDist = Number.POSITIVE_INFINITY;
    let closeUnitsCount = 0;
    let policeDamagedDelta = 0;

    const pfx = Math.cos(player.angle);
    const pfy = Math.sin(player.angle);
    const prx = -pfy;
    const pry = pfx;

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.active) continue;

      if (u.isWrecked) {
        u.speed *= Math.exp(-3.5 * dt);
        u.vx *= Math.exp(-3.5 * dt);
        u.vy *= Math.exp(-3.5 * dt);
        u.x += u.vx * dt;
        u.y += u.vy * dt;
        u.mesh.root.position.set(u.x, 0, u.y);
        u.mesh.applyDamage(0);
        continue;
      }

      if (u.role !== 'roadblock') {
        let tx = player.x;
        let ty = player.y;
        if (u.role === 'flank_left') {
          tx = player.x + prx * 26 - pfx * 12;
          ty = player.y + pry * 26 - pfy * 12;
        } else if (u.role === 'flank_right') {
          tx = player.x - prx * 26 - pfx * 12;
          ty = player.y - pry * 26 - pfy * 12;
        } else if (u.role === 'box_front') {
          tx = player.x + pfx * 55;
          ty = player.y + pfy * 55;
        }

        const dx = tx - u.x;
        const dy = ty - u.y;
        const dist = Math.hypot(dx, dy);
        const targetAngle = Math.atan2(dy, dx);
        const diff = normalizeAngle(targetAngle - u.angle);
        u.angle = normalizeAngle(
          u.angle + Math.max(-2.7 * dt, Math.min(2.7 * dt, diff * 4.2 * dt))
        );

        const maxPoliceSpeed = 305 + stars * 14;
        const desiredSpeed =
          dist > 220
            ? maxPoliceSpeed
            : u.role === 'ram'
              ? maxPoliceSpeed * 1.04
              : Math.max(150, Math.abs(player.speed) * 1.06);

        u.speed += (desiredSpeed - u.speed) * Math.min(1, 2.8 * dt);
        u.vx = Math.cos(u.angle) * u.speed;
        u.vy = Math.sin(u.angle) * u.speed;
        u.x = Math.max(24, Math.min(this.track.worldWidth - 24, u.x + u.vx * dt));
        u.y = Math.max(24, Math.min(this.track.worldHeight - 24, u.y + u.vy * dt));
      }

      if (u.mesh.lightbarRed && u.mesh.lightbarBlue) {
        const flash = Math.floor(elapsedTime * 10) % 2 === 0;
        u.mesh.lightbarRed.emissiveIntensity = flash ? 3.8 : 0.15;
        u.mesh.lightbarBlue.emissiveIntensity = flash ? 0.15 : 3.8;
      }

      u.mesh.root.position.set(u.x, 0, u.y);
      u.mesh.root.rotation.y = -u.angle;
      const wheelSpin = (u.speed * dt) / 4.2;
      for (const w of u.mesh.wheels) w.rotation.y += wheelSpin;

      const dToPlayer = Math.hypot(player.x - u.x, player.y - u.y);
      if (dToPlayer < closestDist) closestDist = dToPlayer;
      if (dToPlayer < 82) closeUnitsCount += 1;

      if (dToPlayer < 38) {
        const nx = (player.x - u.x) / Math.max(0.01, dToPlayer);
        const ny = (player.y - u.y) / Math.max(0.01, dToPlayer);
        u.x -= nx * 12;
        u.y -= ny * 12;
        const rel = Math.hypot(player.vx - u.vx, player.vy - u.vy);
        if (rel > 45) {
          const dmg = (rel - 45) * 0.25;
          u.health = Math.max(0, u.health - dmg);
          policeDamagedDelta += dmg;
          onImpactSound?.(Math.min(1, rel / 240));
          onSparks?.((player.x + u.x) * 0.5, (player.y + u.y) * 0.5);
          if (u.health <= 0) {
            u.isWrecked = true;
            u.wreckTimer = 8.0;
            this.setChatter('DISPATCH: Unit disabled!');
          }
        }
      }
    }

    // Evade & Bust Logic
    let evaded = false;
    const evadeThreshold = 9 + stars * 1.2;
    const bustThreshold = 3.5;

    if (stars > 0 && !this.isBusted) {
      const heliSight = stars >= 4 && Math.hypot(player.x - this.heliX, player.y - this.heliZ) < 180;
      if (closestDist > 280 && !heliSight) {
        this.evadeTimer += dt;
        this.bustTimer = Math.max(0, this.bustTimer - dt * 2);
        if (this.evadeTimer >= evadeThreshold) {
          evaded = true;
          this.evadeTimer = 0;
          this.bustTimer = 0;
          this.setChatter('Suspect evaded pursuit!');
          this.deactivateAll();
        }
      } else {
        this.evadeTimer = Math.max(0, this.evadeTimer - dt * 1.5);
        if ((player.kmh < 20 && closeUnitsCount >= 1) || player.isWrecked) {
          this.bustTimer += dt * (player.isWrecked ? 2.5 : 1 + (closeUnitsCount - 1) * 0.45);
          if (this.bustTimer >= bustThreshold) {
            this.isBusted = true;
            this.setChatter('DISPATCH: Suspect BUSTED!');
          }
        } else {
          this.bustTimer = Math.max(0, this.bustTimer - dt * 1.5);
        }
      }
    }

    return {
      evadeProgress: stars > 0 ? Math.min(1, this.evadeTimer / evadeThreshold) : 0,
      bustProgress: stars > 0 ? Math.min(1, this.bustTimer / bustThreshold) : 0,
      isBusted: this.isBusted,
      evaded,
      hitSpikeStrip,
      radioChatter: this.radioChatter,
      policeDamagedDelta
    };
  }

  resetPursuit(): void {
    this.deactivateAll();
    this.evadeTimer = 0;
    this.bustTimer = 0;
    this.isBusted = false;
    this.prevStars = 0;
    this.spawnCooldown = 0;
    this.radioChatter = null;
    this.radioTimer = 0;
  }

  deactivateAll(): void {
    for (let i = 0; i < this.units.length; i++) {
      this.units[i].active = false;
      this.units[i].mesh.root.visible = false;
    }

    for (const st of this.spikeStrips) {
      this.scene.remove(st.mesh);
      st.mesh.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
    this.spikeStrips.length = 0;

    if (this.heliGroup) {
      this.heliGroup.visible = false;
    }
  }

  clearAll(): void {
    this.deactivateAll();
    for (const u of this.units) {
      this.scene.remove(u.mesh.root);
      u.mesh.dispose();
    }
    this.units.length = 0;

    if (this.heliGroup) {
      this.scene.remove(this.heliGroup);
      this.heliGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.heliGroup = null;
      this.heliRotor = null;
    }
  }
}
