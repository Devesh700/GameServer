import * as THREE from 'three';

interface GpuParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  startSize: number;
  endSize: number;
  r: number;
  g: number;
  b: number;
}

const MAX_GPU_PARTICLES = 360;
const MAX_SKID_MARKS = 480;

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vAlpha = aAlpha;
    vColor = color;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (320.0 / max(1.0, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.08, d);
    gl_FragColor = vec4(vColor, vAlpha * soft);
  }
`;

export class ParticleSystem3D {
  readonly group = new THREE.Group();
  private activeParticles: GpuParticle[] = [];

  private readonly positions = new Float32Array(MAX_GPU_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_GPU_PARTICLES * 3);
  private readonly sizes = new Float32Array(MAX_GPU_PARTICLES);
  private readonly alphas = new Float32Array(MAX_GPU_PARTICLES);

  private readonly pointsGeo: THREE.BufferGeometry;
  private readonly pointsMat: THREE.ShaderMaterial;
  private readonly pointsMesh: THREE.Points;

  // Twin rear-wheel skid mark instanced trail renderer
  private readonly skidGeo = new THREE.PlaneGeometry(8.5, 3.0);
  private readonly skidMat = new THREE.MeshBasicMaterial({
    color: 0x07080b,
    transparent: true,
    opacity: 0.55,
    depthWrite: false
  });
  private readonly skidInst: THREE.InstancedMesh;
  private skidIndex = 0;
  private readonly skidDummy = new THREE.Object3D();

  constructor() {
    this.pointsGeo = new THREE.BufferGeometry();
    this.pointsGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.positions, 3)
    );
    this.pointsGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.colors, 3)
    );
    this.pointsGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(this.sizes, 1)
    );
    this.pointsGeo.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(this.alphas, 1)
    );
    this.pointsGeo.setDrawRange(0, 0);

    this.pointsMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false
    });

    this.pointsMesh = new THREE.Points(this.pointsGeo, this.pointsMat);
    this.pointsMesh.frustumCulled = false;
    this.group.add(this.pointsMesh);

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

  private spawn(p: GpuParticle): void {
    if (this.activeParticles.length >= MAX_GPU_PARTICLES) {
      this.activeParticles.shift();
    }
    this.activeParticles.push(p);
  }

  emitSparks(x: number, y: number, z: number, count = 14): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 150;
      this.spawn({
        x,
        y,
        z,
        vx: Math.cos(angle) * speed,
        vy: 55 + Math.random() * 110,
        vz: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.25 + Math.random() * 0.22,
        gravity: 340,
        startSize: 4.5,
        endSize: 1.0,
        r: 1.0,
        g: 0.78,
        b: 0.22
      });
    }
  }

  emitDriftSparks(
    x: number,
    y: number,
    z: number,
    isMiniTurboCharged: boolean
  ): void {
    for (let i = 0; i < 3; i++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * 7,
        y,
        z: z + (Math.random() - 0.5) * 7,
        vx: (Math.random() - 0.5) * 85,
        vy: 30 + Math.random() * 55,
        vz: (Math.random() - 0.5) * 85,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.12,
        gravity: 260,
        startSize: 4.0,
        endSize: 1.2,
        r: isMiniTurboCharged ? 0.25 : 1.0,
        g: isMiniTurboCharged ? 0.78 : 0.45,
        b: isMiniTurboCharged ? 1.0 : 0.1
      });
    }
  }

  emitSmoke(x: number, y: number, z: number, dense = false): void {
    const count = dense ? 3 : 1;
    for (let i = 0; i < count; i++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * 8,
        y,
        z: z + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 24,
        vy: 14 + Math.random() * 20,
        vz: (Math.random() - 0.5) * 24,
        life: 0,
        maxLife: dense ? 0.65 + Math.random() * 0.25 : 0.45 + Math.random() * 0.2,
        gravity: -4,
        startSize: dense ? 8.5 : 6.0,
        endSize: dense ? 26.0 : 18.0,
        r: 0.78,
        g: 0.82,
        b: 0.88
      });
    }
  }

  emitRainSpray(x: number, y: number, z: number, vx: number, vz: number): void {
    for (let i = 0; i < 2; i++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * 5,
        y,
        z: z + (Math.random() - 0.5) * 5,
        vx: vx * 0.25 + (Math.random() - 0.5) * 18,
        vy: 10 + Math.random() * 14,
        vz: vz * 0.25 + (Math.random() - 0.5) * 18,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.14,
        gravity: 55,
        startSize: 4.5,
        endSize: 13.5,
        r: 0.68,
        g: 0.78,
        b: 0.9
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
    for (let i = this.activeParticles.length - 1; i >= 0; i--) {
      const p = this.activeParticles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.activeParticles.splice(i, 1);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.4, p.y + p.vy * dt);
      p.z += p.vz * dt;
    }

    const count = this.activeParticles.length;
    for (let i = 0; i < count; i++) {
      const p = this.activeParticles[i];
      const t = p.life / p.maxLife;
      const i3 = i * 3;
      this.positions[i3] = p.x;
      this.positions[i3 + 1] = p.y;
      this.positions[i3 + 2] = p.z;
      this.colors[i3] = p.r;
      this.colors[i3 + 1] = p.g;
      this.colors[i3 + 2] = p.b;
      this.sizes[i] = p.startSize + (p.endSize - p.startSize) * t;
      this.alphas[i] = (1 - t) * 0.68;
    }

    this.pointsGeo.setDrawRange(0, count);
    (this.pointsGeo.attributes.position as THREE.BufferAttribute).needsUpdate =
      true;
    (this.pointsGeo.attributes.color as THREE.BufferAttribute).needsUpdate =
      true;
    (this.pointsGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate =
      true;
    (this.pointsGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate =
      true;
  }

  dispose(): void {
    this.activeParticles = [];
    this.pointsGeo.dispose();
    this.pointsMat.dispose();
    this.skidGeo.dispose();
    this.skidMat.dispose();
    this.skidInst.dispose();
  }
}
