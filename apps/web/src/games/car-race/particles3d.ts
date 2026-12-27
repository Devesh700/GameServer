import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  growRate: number;
}

const MAX_SKID_MARKS = 320;

export class ParticleSystem3D {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];

  private readonly sparkGeo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
  private readonly smokeGeo = new THREE.SphereGeometry(2.4, 6, 6);

  private readonly sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15
  });
  private readonly driftSparkOrangeMat = new THREE.MeshBasicMaterial({
    color: 0xf97316
  });
  private readonly driftSparkCyanMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8
  });
  private readonly smokeMat = new THREE.MeshBasicMaterial({
    color: 0xcbd5e1,
    transparent: true,
    opacity: 0.42
  });

  // Ring-buffered instanced skid marks on asphalt (1 draw call)
  private readonly skidGeo = new THREE.PlaneGeometry(7.5, 2.8);
  private readonly skidMat = new THREE.MeshBasicMaterial({
    color: 0x05080f,
    transparent: true,
    opacity: 0.48,
    depthWrite: false
  });
  private readonly skidInst: THREE.InstancedMesh;
  private skidIndex = 0;
  private readonly skidDummy = new THREE.Object3D();

  constructor() {
    this.skidInst = new THREE.InstancedMesh(
      this.skidGeo,
      this.skidMat,
      MAX_SKID_MARKS
    );
    this.skidInst.frustumCulled = false;
    this.skidDummy.scale.set(0, 0, 0);
    this.skidDummy.updateMatrix();
    for (let i = 0; i < MAX_SKID_MARKS; i++) {
      this.skidInst.setMatrixAt(i, this.skidDummy.matrix);
    }
    this.skidInst.instanceMatrix.needsUpdate = true;
    this.group.add(this.skidInst);
  }

  emitSparks(x: number, y: number, z: number, count = 12): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      mesh.position.set(x, y, z);
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 140;
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy: 60 + Math.random() * 110,
        vz: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.22,
        gravity: 340,
        growRate: -1.5
      });
    }
  }

  emitDriftSparks(
    x: number,
    y: number,
    z: number,
    isMiniTurboCharged: boolean
  ): void {
    if (this.particles.length > 180) return;
    const mat = isMiniTurboCharged
      ? this.driftSparkCyanMat
      : this.driftSparkOrangeMat;

    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(
        x + (Math.random() - 0.5) * 6,
        y,
        z + (Math.random() - 0.5) * 6
      );
      this.group.add(mesh);

      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 75,
        vy: 30 + Math.random() * 55,
        vz: (Math.random() - 0.5) * 75,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.12,
        gravity: 260,
        growRate: -1.2
      });
    }
  }

  emitSmoke(x: number, y: number, z: number, dense = false): void {
    if (this.particles.length > 180) return;
    const count = dense ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
      mesh.position.set(
        x + (Math.random() - 0.5) * 8,
        y,
        z + (Math.random() - 0.5) * 8
      );
      this.group.add(mesh);

      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 20,
        vy: 16 + Math.random() * 20,
        vz: (Math.random() - 0.5) * 20,
        life: 0,
        maxLife: dense ? 0.45 + Math.random() * 0.2 : 0.32 + Math.random() * 0.18,
        gravity: 0,
        growRate: dense ? 3.4 : 2.6
      });
    }
  }

  emitSkidMark(x: number, z: number, angle: number): void {
    this.skidDummy.position.set(x, 0.082, z);
    this.skidDummy.rotation.set(-Math.PI / 2, 0, -angle);
    this.skidDummy.scale.set(1, 1, 1);
    this.skidDummy.updateMatrix();
    this.skidInst.setMatrixAt(this.skidIndex, this.skidDummy.matrix);
    this.skidInst.instanceMatrix.needsUpdate = true;
    this.skidIndex = (this.skidIndex + 1) % MAX_SKID_MARKS;
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.5, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;

      const t = p.life / p.maxLife;
      const scale = Math.max(0.15, 1 + p.growRate * t);
      p.mesh.scale.setScalar(scale);
    }
  }

  dispose(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
    }
    this.particles = [];
    this.sparkGeo.dispose();
    this.smokeGeo.dispose();
    this.skidGeo.dispose();
    this.sparkMat.dispose();
    this.driftSparkOrangeMat.dispose();
    this.driftSparkCyanMat.dispose();
    this.smokeMat.dispose();
    this.skidMat.dispose();
    this.skidInst.dispose();
  }
}
