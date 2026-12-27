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

export class ParticleSystem3D {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];

  private readonly sparkGeo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
  private readonly smokeGeo = new THREE.SphereGeometry(2.2, 6, 6);

  private readonly sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15
  });
  private readonly smokeMat = new THREE.MeshBasicMaterial({
    color: 0xcbd5e1,
    transparent: true,
    opacity: 0.45
  });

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

  emitSmoke(x: number, y: number, z: number): void {
    if (this.particles.length > 140) return;
    const mesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
    mesh.position.set(
      x + (Math.random() - 0.5) * 6,
      y,
      z + (Math.random() - 0.5) * 6
    );
    this.group.add(mesh);

    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 18,
      vy: 14 + Math.random() * 18,
      vz: (Math.random() - 0.5) * 18,
      life: 0,
      maxLife: 0.35 + Math.random() * 0.2,
      gravity: 0,
      growRate: 2.8
    });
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
    this.sparkMat.dispose();
    this.smokeMat.dispose();
  }
}
