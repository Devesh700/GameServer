import * as THREE from 'three';

interface ParticleSlot {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  growRate: number;
  active: boolean;
}

interface SkidSlot {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  active: boolean;
}

interface StreakSlot {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

export class ParticleSystem3D {
  readonly group = new THREE.Group();
  private slots: ParticleSlot[] = [];
  private skidSlots: SkidSlot[] = [];
  private streakSlots: StreakSlot[] = [];
  private skidCursor = 0;

  private sharedGeo: THREE.SphereGeometry;
  private skidGeo: THREE.PlaneGeometry;
  private streakGeo: THREE.BoxGeometry;

  constructor(poolSize = 180, skidPoolSize = 140, streakPoolSize = 28) {
    this.sharedGeo = new THREE.SphereGeometry(0.9, 6, 6);
    for (let i = 0; i < poolSize; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.9
      });
      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.slots.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.3,
        gravity: 0,
        growRate: 0,
        active: false
      });
    }

    this.skidGeo = new THREE.PlaneGeometry(5.5, 2.4);
    this.skidGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < skidPoolSize; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x090d14,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.skidGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.skidSlots.push({
        mesh,
        life: 0,
        maxLife: 3.5,
        active: false
      });
    }

    this.streakGeo = new THREE.BoxGeometry(10, 0.18, 0.18);
    for (let i = 0; i < streakPoolSize; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.streakGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.streakSlots.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.22,
        active: false
      });
    }
  }

  spawnNitroTrail(x: number, y: number, z: number, angle: number): void {
    const slot = this.slots.find((s) => !s.active);
    if (!slot) return;

    const spread = (Math.random() - 0.5) * 0.4;
    const exhaustAngle = angle + Math.PI + spread;
    const speed = 45 + Math.random() * 40;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.24;
    slot.gravity = 0;
    slot.growRate = -0.7;
    slot.vx = Math.cos(exhaustAngle) * speed;
    slot.vy = 4 + Math.random() * 8;
    slot.vz = Math.sin(exhaustAngle) * speed;

    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(1.3);
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(Math.random() > 0.35 ? 0x22d3ee : 0xf97316);
    mat.opacity = 0.9;
    slot.mesh.visible = true;
  }

  spawnDriftSmoke(x: number, z: number): void {
    const slot = this.slots.find((s) => !s.active);
    if (!slot) return;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.48 + Math.random() * 0.2;
    slot.gravity = -14; // gently rises
    slot.growRate = 2.6;
    slot.vx = (Math.random() - 0.5) * 18;
    slot.vy = 10 + Math.random() * 12;
    slot.vz = (Math.random() - 0.5) * 18;

    slot.mesh.position.set(x, 1.4, z);
    slot.mesh.scale.setScalar(1.4);
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(0xcbd5e1);
    mat.opacity = 0.45;
    slot.mesh.visible = true;
  }

  spawnDriftSparks(x: number, z: number, angle: number, driftCharge: number): void {
    const isSuper = driftCharge >= 60;
    const count = isSuper ? 3 : 2;
    let spawned = 0;

    for (const slot of this.slots) {
      if (slot.active) continue;
      const spread = (Math.random() - 0.5) * 0.9;
      const backAngle = angle + Math.PI + spread;
      const speed = 35 + Math.random() * 55;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.22 + Math.random() * 0.12;
      slot.gravity = 130;
      slot.growRate = -0.6;
      slot.vx = Math.cos(backAngle) * speed;
      slot.vy = 18 + Math.random() * 32;
      slot.vz = Math.sin(backAngle) * speed;

      slot.mesh.position.set(x, 1.5, z);
      slot.mesh.scale.setScalar(0.65);
      const mat = slot.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(
        isSuper
          ? Math.random() > 0.35
            ? 0x38bdf8
            : 0xf8fafc
          : Math.random() > 0.4
            ? 0xf97316
            : 0xfacc15
      );
      mat.opacity = 1;
      slot.mesh.visible = true;

      spawned += 1;
      if (spawned >= count) break;
    }
  }

  spawnSparkBurst(x: number, y: number, z: number, count = 16): void {
    let spawned = 0;
    for (const slot of this.slots) {
      if (slot.active) continue;
      const theta = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 85;
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.38 + Math.random() * 0.18;
      slot.gravity = 160;
      slot.growRate = -0.7;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 35 + Math.random() * 65;
      slot.vz = Math.sin(theta) * speed;

      slot.mesh.position.set(x, y, z);
      slot.mesh.scale.setScalar(0.85);
      const mat = slot.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(Math.random() > 0.4 ? 0xfacc15 : 0xf97316);
      mat.opacity = 1;
      slot.mesh.visible = true;

      spawned += 1;
      if (spawned >= count) break;
    }
  }

  spawnSkidMark(x: number, z: number, angle: number): void {
    const slot = this.skidSlots[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.skidSlots.length;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 3.5;
    slot.mesh.position.set(x, 0.08, z);
    slot.mesh.rotation.y = -angle;
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.52;
    slot.mesh.visible = true;
  }

  spawnSpeedStreak(
    camX: number,
    camY: number,
    camZ: number,
    angle: number,
    isBoosting: boolean
  ): void {
    const slot = this.streakSlots.find((s) => !s.active);
    if (!slot) return;

    const fx = Math.cos(angle);
    const fz = Math.sin(angle);
    const rx = -fz;
    const rz = fx;

    const sideOffset = (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 18);
    const heightOffset = -4 + Math.random() * 14;
    const ahead = 42 + Math.random() * 24;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.2;
    slot.vx = -fx * 280;
    slot.vy = 0;
    slot.vz = -fz * 280;

    slot.mesh.position.set(
      camX + fx * ahead + rx * sideOffset,
      Math.max(2, camY + heightOffset),
      camZ + fz * ahead + rz * sideOffset
    );
    slot.mesh.rotation.y = -angle;
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(isBoosting ? 0x67e8f9 : 0xe2e8f0);
    mat.opacity = isBoosting ? 0.65 : 0.35;
    slot.mesh.visible = true;
  }

  update(dt: number): void {
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.life += dt;
      if (slot.life >= slot.maxLife) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      slot.vy -= slot.gravity * dt;
      slot.mesh.position.x += slot.vx * dt;
      slot.mesh.position.y = Math.max(0.5, slot.mesh.position.y + slot.vy * dt);
      slot.mesh.position.z += slot.vz * dt;

      const t = slot.life / slot.maxLife;
      const mat = slot.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * (slot.growRate > 0 ? 0.45 : 1);
      const scale = Math.max(0.2, 1.1 + slot.growRate * t);
      slot.mesh.scale.setScalar(scale);
    }

    for (const skid of this.skidSlots) {
      if (!skid.active) continue;
      skid.life += dt;
      if (skid.life >= skid.maxLife) {
        skid.active = false;
        skid.mesh.visible = false;
        continue;
      }
      const t = skid.life / skid.maxLife;
      (skid.mesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * (1 - t);
    }

    for (const streak of this.streakSlots) {
      if (!streak.active) continue;
      streak.life += dt;
      if (streak.life >= streak.maxLife) {
        streak.active = false;
        streak.mesh.visible = false;
        continue;
      }
      streak.mesh.position.x += streak.vx * dt;
      streak.mesh.position.z += streak.vz * dt;
      const t = streak.life / streak.maxLife;
      (streak.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - t);
    }
  }

  dispose(): void {
    this.sharedGeo.dispose();
    this.skidGeo.dispose();
    this.streakGeo.dispose();
    for (const slot of this.slots) {
      (slot.mesh.material as THREE.Material).dispose();
    }
    for (const skid of this.skidSlots) {
      (skid.mesh.material as THREE.Material).dispose();
    }
    for (const streak of this.streakSlots) {
      (streak.mesh.material as THREE.Material).dispose();
    }
    this.slots = [];
    this.skidSlots = [];
    this.streakSlots = [];
  }
}
