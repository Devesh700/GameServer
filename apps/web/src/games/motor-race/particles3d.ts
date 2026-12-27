import * as THREE from 'three';

const GPU_PARTICLE_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aVelocity;
  attribute float aBirthTime;
  attribute float aLife;
  attribute float aSize;
  attribute float aGravity;
  attribute float aGrow;
  attribute vec3 aColor;

  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    float age = uTime - aBirthTime;
    if (age < 0.0 || age > aLife || aLife <= 0.0) {
      gl_Position = vec4(0.0, 0.0, -9999.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = aColor;
      return;
    }

    float t = clamp(age / aLife, 0.0, 1.0);
    vec3 pos = position + aVelocity * age;
    pos.y = max(0.35, pos.y - 0.5 * aGravity * age * age);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float sizeScale = max(0.15, 1.0 + aGrow * t);
    gl_PointSize = clamp((aSize * sizeScale * 300.0) / max(1.0, -mvPos.z), 1.0, 64.0);

    vAlpha = (1.0 - t) * (aGrow > 0.5 ? 0.52 : 0.95);
    vColor = aColor;
  }
`;

const GPU_PARTICLE_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 cxy = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(cxy, cxy);
    if (r2 > 1.0) discard;
    float soft = exp(-r2 * 2.4);
    gl_FragColor = vec4(vColor, vAlpha * soft);
  }
`;

interface SkidSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  z: number;
  angle: number;
}

interface StreakSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  angle: number;
}

export class ParticleSystem3D {
  readonly group = new THREE.Group();

  private readonly maxGpuParticles = 420;
  private gpuCursor = 0;
  private gpuTime = 0;
  private readonly gpuGeo: THREE.BufferGeometry;
  private readonly gpuMat: THREE.ShaderMaterial;
  private readonly gpuPoints: THREE.Points;

  private readonly posArr: Float32Array;
  private readonly velArr: Float32Array;
  private readonly birthArr: Float32Array;
  private readonly lifeArr: Float32Array;
  private readonly sizeArr: Float32Array;
  private readonly gravArr: Float32Array;
  private readonly growArr: Float32Array;
  private readonly colArr: Float32Array;

  private skidInst: THREE.InstancedMesh;
  private skidSlots: SkidSlot[] = [];
  private skidCursor = 0;

  private streakInst: THREE.InstancedMesh;
  private streakSlots: StreakSlot[] = [];
  private dummy = new THREE.Object3D();

  constructor(skidPoolSize = 320, streakPoolSize = 36) {
    // 1. GPU Shader Points Particle System (smoke, sparks, nitro)
    this.posArr = new Float32Array(this.maxGpuParticles * 3);
    this.velArr = new Float32Array(this.maxGpuParticles * 3);
    this.birthArr = new Float32Array(this.maxGpuParticles);
    this.lifeArr = new Float32Array(this.maxGpuParticles);
    this.sizeArr = new Float32Array(this.maxGpuParticles);
    this.gravArr = new Float32Array(this.maxGpuParticles);
    this.growArr = new Float32Array(this.maxGpuParticles);
    this.colArr = new Float32Array(this.maxGpuParticles * 3);

    this.birthArr.fill(-100);

    this.gpuGeo = new THREE.BufferGeometry();
    this.gpuGeo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    this.gpuGeo.setAttribute('aVelocity', new THREE.BufferAttribute(this.velArr, 3));
    this.gpuGeo.setAttribute('aBirthTime', new THREE.BufferAttribute(this.birthArr, 1));
    this.gpuGeo.setAttribute('aLife', new THREE.BufferAttribute(this.lifeArr, 1));
    this.gpuGeo.setAttribute('aSize', new THREE.BufferAttribute(this.sizeArr, 1));
    this.gpuGeo.setAttribute('aGravity', new THREE.BufferAttribute(this.gravArr, 1));
    this.gpuGeo.setAttribute('aGrow', new THREE.BufferAttribute(this.growArr, 1));
    this.gpuGeo.setAttribute('aColor', new THREE.BufferAttribute(this.colArr, 3));

    this.gpuMat = new THREE.ShaderMaterial({
      vertexShader: GPU_PARTICLE_VERT,
      fragmentShader: GPU_PARTICLE_FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending
    });

    this.gpuPoints = new THREE.Points(this.gpuGeo, this.gpuMat);
    this.gpuPoints.frustumCulled = false;
    this.group.add(this.gpuPoints);

    // 2. Instanced Skid Mark Trail Renderer (1 draw call)
    const skidGeo = new THREE.PlaneGeometry(5.2, 1.8);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b0d11,
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    });
    this.skidInst = new THREE.InstancedMesh(skidGeo, skidMat, skidPoolSize);
    this.skidInst.frustumCulled = false;
    this.skidInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < skidPoolSize; i++) {
      this.skidSlots.push({
        active: false,
        life: 0,
        maxLife: 4.0,
        x: 0,
        z: 0,
        angle: 0
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.skidInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.group.add(this.skidInst);

    // 3. Instanced Motion-Blur Speed Streaks (1 draw call)
    const streakGeo = new THREE.BoxGeometry(14, 0.16, 0.16);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.streakInst = new THREE.InstancedMesh(streakGeo, streakMat, streakPoolSize);
    this.streakInst.frustumCulled = false;
    this.streakInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < streakPoolSize; i++) {
      this.streakSlots.push({
        active: false,
        life: 0,
        maxLife: 0.18,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vz: 0,
        angle: 0
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.streakInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.group.add(this.streakInst);
  }

  private emitGpuParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    gravity: number,
    grow: number,
    r: number,
    g: number,
    b: number
  ): void {
    const idx = this.gpuCursor;
    this.gpuCursor = (this.gpuCursor + 1) % this.maxGpuParticles;

    const i3 = idx * 3;
    this.posArr[i3] = x;
    this.posArr[i3 + 1] = y;
    this.posArr[i3 + 2] = z;

    this.velArr[i3] = vx;
    this.velArr[i3 + 1] = vy;
    this.velArr[i3 + 2] = vz;

    this.birthArr[idx] = this.gpuTime;
    this.lifeArr[idx] = life;
    this.sizeArr[idx] = size;
    this.gravArr[idx] = gravity;
    this.growArr[idx] = grow;

    this.colArr[i3] = r;
    this.colArr[i3 + 1] = g;
    this.colArr[i3 + 2] = b;

    this.gpuGeo.attributes.position.needsUpdate = true;
    this.gpuGeo.attributes.aVelocity.needsUpdate = true;
    this.gpuGeo.attributes.aBirthTime.needsUpdate = true;
    this.gpuGeo.attributes.aLife.needsUpdate = true;
    this.gpuGeo.attributes.aSize.needsUpdate = true;
    this.gpuGeo.attributes.aGravity.needsUpdate = true;
    this.gpuGeo.attributes.aGrow.needsUpdate = true;
    this.gpuGeo.attributes.aColor.needsUpdate = true;
  }

  spawnNitroTrail(x: number, y: number, z: number, angle: number): void {
    const spread = (Math.random() - 0.5) * 0.35;
    const exhaustAngle = angle + Math.PI + spread;
    const speed = 42 + Math.random() * 35;
    const isCyan = Math.random() > 0.3;
    this.emitGpuParticle(
      x,
      y,
      z,
      Math.cos(exhaustAngle) * speed,
      3 + Math.random() * 6,
      Math.sin(exhaustAngle) * speed,
      0.24,
      2.6,
      0,
      -0.6,
      isCyan ? 0.15 : 0.98,
      isCyan ? 0.82 : 0.5,
      isCyan ? 0.98 : 0.1
    );
  }

  spawnDriftSmoke(x: number, z: number): void {
    for (let k = 0; k < 2; k++) {
      this.emitGpuParticle(
        x + (Math.random() - 0.5) * 2.5,
        1.2,
        z + (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 16,
        10 + Math.random() * 14,
        (Math.random() - 0.5) * 16,
        0.55 + Math.random() * 0.25,
        3.2,
        -12,
        2.8,
        0.78,
        0.82,
        0.88
      );
    }
  }

  spawnDriftSparks(x: number, z: number, angle: number, driftCharge: number): void {
    const isSuper = driftCharge >= 60;
    const count = isSuper ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 0.85;
      const backAngle = angle + Math.PI + spread;
      const speed = 35 + Math.random() * 55;
      this.emitGpuParticle(
        x,
        1.4,
        z,
        Math.cos(backAngle) * speed,
        16 + Math.random() * 28,
        Math.sin(backAngle) * speed,
        0.24 + Math.random() * 0.12,
        1.5,
        130,
        -0.5,
        isSuper ? 0.25 : 0.98,
        isSuper ? 0.78 : 0.62,
        isSuper ? 1.0 : 0.15
      );
    }
  }

  spawnSparkBurst(x: number, y: number, z: number, count = 18): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const speed = 38 + Math.random() * 82;
      this.emitGpuParticle(
        x,
        y,
        z,
        Math.cos(theta) * speed,
        28 + Math.random() * 55,
        Math.sin(theta) * speed,
        0.36 + Math.random() * 0.18,
        1.8,
        165,
        -0.6,
        0.98,
        0.65 + Math.random() * 0.3,
        0.12
      );
    }
  }

  /**
   * Draws center rear-tire mark + dual-edge rubber skid marks when drifting/braking.
   */
  spawnSkidMark(x: number, z: number, angle: number, dualEdge = false): void {
    const emitAt = (px: number, pz: number) => {
      const idx = this.skidCursor;
      this.skidCursor = (this.skidCursor + 1) % this.skidSlots.length;
      const slot = this.skidSlots[idx];
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 4.2;
      slot.x = px;
      slot.z = pz;
      slot.angle = angle;
    };

    emitAt(x, z);
    if (dualEdge) {
      const rx = -Math.sin(angle) * 2.2;
      const rz = Math.cos(angle) * 2.2;
      emitAt(x + rx, z + rz);
      emitAt(x - rx, z - rz);
    }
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
    const sideOffset = (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 20);
    const heightOffset = -4 + Math.random() * 14;
    const ahead = 44 + Math.random() * 24;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = isBoosting ? 0.16 : 0.22;
    slot.x = camX + fx * ahead + rx * sideOffset;
    slot.y = Math.max(2, camY + heightOffset);
    slot.z = camZ + fz * ahead + rz * sideOffset;
    slot.vx = -fx * (isBoosting ? 340 : 250);
    slot.vz = -fz * (isBoosting ? 340 : 250);
    slot.angle = angle;
  }

  update(dt: number): void {
    this.gpuTime += dt;
    this.gpuMat.uniforms.uTime.value = this.gpuTime;

    let skidDirty = false;
    for (let i = 0; i < this.skidSlots.length; i++) {
      const s = this.skidSlots[i];
      if (!s.active) continue;
      skidDirty = true;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.skidInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const scale = Math.max(0.05, 1 - s.life / s.maxLife);
      this.dummy.position.set(s.x, 0.08, s.z);
      this.dummy.rotation.set(0, -s.angle, 0);
      this.dummy.scale.set(1, 1, scale);
      this.dummy.updateMatrix();
      this.skidInst.setMatrixAt(i, this.dummy.matrix);
    }
    if (skidDirty) {
      this.skidInst.instanceMatrix.needsUpdate = true;
    }

    let streakDirty = false;
    for (let i = 0; i < this.streakSlots.length; i++) {
      const s = this.streakSlots[i];
      if (!s.active) continue;
      streakDirty = true;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.streakInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      const scale = Math.max(0.1, 1 - s.life / s.maxLife);
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.rotation.set(0, -s.angle, 0);
      this.dummy.scale.set(scale, 1, 1);
      this.dummy.updateMatrix();
      this.streakInst.setMatrixAt(i, this.dummy.matrix);
    }
    if (streakDirty) {
      this.streakInst.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.gpuGeo.dispose();
    this.gpuMat.dispose();
    this.skidInst.geometry.dispose();
    (this.skidInst.material as THREE.Material).dispose();
    this.streakInst.geometry.dispose();
    (this.streakInst.material as THREE.Material).dispose();
    this.skidSlots = [];
    this.streakSlots = [];
  }
}
