import * as THREE from 'three';

interface ParticleSlot {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  active: boolean;
}

export class ParticleSystem3D {
  readonly group = new THREE.Group();
  private slots: ParticleSlot[] = [];
  private sharedGeo: THREE.SphereGeometry;

  constructor(poolSize = 140) {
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
      mat.opacity = 1 - t;
      slot.mesh.scale.setScalar(Math.max(0.2, 1.1 * (1 - t * 0.7)));
    }
  }

  dispose(): void {
    this.sharedGeo.dispose();
    for (const slot of this.slots) {
      (slot.mesh.material as THREE.Material).dispose();
    }
    this.slots = [];
  }
}
