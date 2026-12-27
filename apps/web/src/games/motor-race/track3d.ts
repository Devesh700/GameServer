import * as THREE from 'three';
import { TRACKS, type Vec2 } from '@gamehub/shared';
import { HIGHWAY_OBSTACLES } from './types';

export interface Track3DHandle {
  group: THREE.Group;
  boostPadRings: THREE.Mesh[];
  update: (timeSec: number) => void;
  dispose: () => void;
}

let cachedAsphaltMap: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;

function getAsphaltTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedAsphaltMap && cachedAsphaltRoughness) {
    return { map: cachedAsphaltMap, roughnessMap: cachedAsphaltRoughness };
  }

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 256;
  colorCanvas.height = 256;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rCtx = roughCanvas.getContext('2d');

  if (cCtx && rCtx) {
    cCtx.fillStyle = '#182030';
    cCtx.fillRect(0, 0, 256, 256);

    rCtx.fillStyle = 'rgb(165, 165, 165)';
    rCtx.fillRect(0, 0, 256, 256);

    // Asphalt micro-grain + wet/worn specular streaks
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 20 + Math.floor(Math.random() * 28);
      cCtx.fillStyle = `rgb(${v},${v + 5},${v + 14})`;
      cCtx.fillRect(x, y, 2, 2);

      const rv = 110 + Math.floor(Math.random() * 110);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }

    // Polished tire-track sheen along lanes
    rCtx.fillStyle = 'rgba(85, 85, 85, 0.38)';
    rCtx.fillRect(0, 56, 256, 36);
    rCtx.fillRect(0, 164, 256, 36);

    // Crisp lane edge lines
    cCtx.fillStyle = 'rgba(248, 250, 252, 0.28)';
    cCtx.fillRect(0, 8, 256, 4);
    cCtx.fillRect(0, 244, 256, 4);

    // Dashed amber center highway line
    cCtx.fillStyle = 'rgba(245, 158, 11, 0.85)';
    cCtx.fillRect(16, 125, 96, 6);
    cCtx.fillRect(144, 125, 96, 6);
  }

  cachedAsphaltMap = new THREE.CanvasTexture(colorCanvas);
  cachedAsphaltMap.wrapS = THREE.RepeatWrapping;
  cachedAsphaltMap.wrapT = THREE.RepeatWrapping;
  cachedAsphaltMap.anisotropy = 4;

  cachedAsphaltRoughness = new THREE.CanvasTexture(roughCanvas);
  cachedAsphaltRoughness.wrapS = THREE.RepeatWrapping;
  cachedAsphaltRoughness.wrapT = THREE.RepeatWrapping;
  cachedAsphaltRoughness.anisotropy = 4;

  return { map: cachedAsphaltMap, roughnessMap: cachedAsphaltRoughness };
}

function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const size = 16;
    for (let y = 0; y < 32; y += size) {
      for (let x = 0; x < 128; x += size) {
        const even = (x / size + y / size) % 2 === 0;
        ctx.fillStyle = even ? '#f8fafc' : '#0f172a';
        ctx.fillRect(x, y, size, size);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  return tex;
}

function createRadialGlowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, inner);
    grad.addColorStop(1, outer);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

function buildRibbonGeometry(
  points: Vec2[],
  width: number,
  yHeight: number,
  uvLengthScale = 0.02
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const n = points.length;
  const halfW = width / 2;

  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.y - a.y;
    const segLen = Math.hypot(dx, dz) || 1;
    const nx = -dz / segLen;
    const nz = dx / segLen;

    const baseVert = i * 4;
    positions.push(
      a.x + nx * halfW, yHeight, a.y + nz * halfW,
      a.x - nx * halfW, yHeight, a.y - nz * halfW,
      b.x + nx * halfW, yHeight, b.y + nz * halfW,
      b.x - nx * halfW, yHeight, b.y - nz * halfW
    );
    for (let k = 0; k < 4; k++) {
      normals.push(0, 1, 0);
    }
    const uLen = segLen * uvLengthScale;
    uvs.push(0, 0, 0, 1, uLen, 0, uLen, 1);

    indices.push(
      baseVert, baseVert + 2, baseVert + 1,
      baseVert + 1, baseVert + 2, baseVert + 3
    );
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

export function buildMotorTrack3D(): Track3DHandle {
  const track = TRACKS['motor-race'];
  const group = new THREE.Group();
  const boostPadRings: THREE.Mesh[] = [];
  const textures: THREE.Texture[] = [];

  // Ground plane
  const groundTex = createGroundTexture();
  textures.push(groundTex);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(5000, 5000),
    new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.95,
      metalness: 0.05
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(track.worldWidth / 2, -0.05, track.worldHeight / 2);
  group.add(ground);

  // Instanced corner discs for seamless asphalt & curb joins
  const cornerAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x182030,
    roughness: 0.65,
    metalness: 0.15
  });
  const cornerCurbMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.7
  });
  const wpCount = track.waypoints.length;
  const curbDiscs = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(track.roadWidth / 2 + 8, track.roadWidth / 2 + 8, 0.02, 24),
    cornerCurbMat,
    wpCount
  );
  const roadDiscs = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(track.roadWidth / 2, track.roadWidth / 2, 0.04, 24),
    cornerAsphaltMat,
    wpCount
  );
  const dummy = new THREE.Object3D();
  track.waypoints.forEach((wp, idx) => {
    dummy.position.set(wp.x, 0.01, wp.y);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    curbDiscs.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(wp.x, 0.03, wp.y);
    dummy.updateMatrix();
    roadDiscs.setMatrixAt(idx, dummy.matrix);
  });
  group.add(curbDiscs, roadDiscs);

  // Curb ribbon
  const curbMesh = new THREE.Mesh(
    buildRibbonGeometry(track.waypoints, track.roadWidth + 16, 0.02, 0.02),
    cornerCurbMat
  );
  group.add(curbMesh);

  // Main asphalt highway ribbon with procedural grain + roughness sheen
  const { map: asphaltMap, roughnessMap: asphaltRough } = getAsphaltTextures();
  const roadMesh = new THREE.Mesh(
    buildRibbonGeometry(track.waypoints, track.roadWidth, 0.05, 0.018),
    new THREE.MeshStandardMaterial({
      map: asphaltMap,
      roughnessMap: asphaltRough,
      roughness: 0.75,
      metalness: 0.18
    })
  );
  group.add(roadMesh);

  // Guardrails, instanced barrier posts & instanced streetlights
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.6,
    roughness: 0.35
  });
  const railAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 0.55
  });

  const pts = track.waypoints;
  const railOffset = track.roadWidth / 2 + 12;
  const postTransforms: Array<{ x: number; z: number; ry: number }> = [];
  const lightTransforms: Array<{ x: number; z: number; nx: number; nz: number; ry: number }> = [];

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.y - a.y;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const angle = Math.atan2(dz, dx);

    for (const side of [-1, 1]) {
      const midX = (a.x + b.x) / 2 + nx * railOffset * side;
      const midZ = (a.y + b.y) / 2 + nz * railOffset * side;

      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(10, len - 24), 2.4, 2),
        railMat
      );
      rail.position.set(midX, 3.2, midZ);
      rail.rotation.y = -angle;
      group.add(rail);

      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(10, len - 24), 0.7, 2.2),
        railAccentMat
      );
      strip.position.set(midX, 3.8, midZ);
      strip.rotation.y = -angle;
      group.add(strip);

      const postCount = Math.max(2, Math.floor(len / 85));
      for (let p = 0; p <= postCount; p++) {
        const t = p / postCount;
        postTransforms.push({
          x: a.x + dx * t + nx * railOffset * side,
          z: a.y + dz * t + nz * railOffset * side,
          ry: -angle
        });
      }
    }

    const poleCount = len > 450 ? 2 : 1;
    for (let p = 0; p < poleCount; p++) {
      const t = (p + 0.5) / poleCount;
      lightTransforms.push({
        x: a.x + dx * t + nx * (railOffset + 8),
        z: a.y + dz * t + nz * (railOffset + 8),
        nx,
        nz,
        ry: -angle
      });
    }
  }

  // Instanced guardrail posts
  const postInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.8, 5, 1.8),
    railMat,
    postTransforms.length
  );
  postTransforms.forEach((pt, idx) => {
    dummy.position.set(pt.x, 2.5, pt.z);
    dummy.rotation.set(0, pt.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(idx, dummy.matrix);
  });
  group.add(postInst);

  // Instanced streetlights
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.7,
    roughness: 0.3
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 1.6
  });
  const polesInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.9, 1.2, 34, 8),
    poleMat,
    lightTransforms.length
  );
  const armsInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(10, 1, 1),
    poleMat,
    lightTransforms.length
  );
  const lampsInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(5, 1.2, 3),
    lampMat,
    lightTransforms.length
  );
  lightTransforms.forEach((lt, idx) => {
    dummy.position.set(lt.x, 17, lt.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    polesInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lt.x - lt.nx * 4, 34, lt.z - lt.nz * 4);
    dummy.rotation.set(0, lt.ry, 0);
    dummy.updateMatrix();
    armsInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lt.x - lt.nx * 8, 33.4, lt.z - lt.nz * 8);
    dummy.rotation.set(0, lt.ry, 0);
    dummy.updateMatrix();
    lampsInst.setMatrixAt(idx, dummy.matrix);
  });
  group.add(polesInst, armsInst, lampsInst);

  // Start/Finish Arch at checkpoint 0
  const startCp = track.checkpoints[0];
  if (startCp) {
    const checkTex = createCheckeredTexture();
    textures.push(checkTex);

    const lineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, track.roadWidth),
      new THREE.MeshBasicMaterial({ map: checkTex })
    );
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.position.set(startCp.x, 0.12, startCp.y);
    group.add(lineMesh);

    const archPillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.7,
      roughness: 0.3
    });
    const archGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 1.5
    });

    const halfSpan = track.roadWidth / 2 + 10;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(6, 46, 6), archPillarMat);
      pillar.position.set(startCp.x, 23, startCp.y + side * halfSpan);
      group.add(pillar);
    }

    const crossbar = new THREE.Mesh(
      new THREE.BoxGeometry(8, 10, halfSpan * 2 + 8),
      archPillarMat
    );
    crossbar.position.set(startCp.x, 45, startCp.y);
    group.add(crossbar);

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(9, 4, halfSpan * 2),
      archGlowMat
    );
    banner.position.set(startCp.x, 45, startCp.y);
    group.add(banner);
  }

  // Nitro boost pads with additive glow halos
  const padHaloTex = createRadialGlowTexture(
    'rgba(34, 211, 238, 0.85)',
    'rgba(34, 211, 238, 0)'
  );
  textures.push(padHaloTex);
  const padHaloMat = new THREE.MeshBasicMaterial({
    map: padHaloTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const padCoreMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.4,
    transparent: true,
    opacity: 0.88
  });
  const padRingMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide
  });

  for (const pad of track.boostPads) {
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(pad.radius * 3, pad.radius * 3),
      padHaloMat
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(pad.x, 0.14, pad.y);
    group.add(halo);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(pad.radius * 0.72, pad.radius * 0.72, 0.3, 24),
      padCoreMat
    );
    disc.position.set(pad.x, 0.2, pad.y);
    group.add(disc);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(pad.radius * 0.8, pad.radius, 28),
      padRingMat
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pad.x, 0.26, pad.y);
    group.add(ring);
    boostPadRings.push(ring);
  }

  // Instanced 3D Highway Obstacle Cones
  const coneCount = HIGHWAY_OBSTACLES.length;
  const coneBases = new THREE.InstancedMesh(
    new THREE.BoxGeometry(16, 2, 16),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }),
    coneCount
  );
  const coneBodies = new THREE.InstancedMesh(
    new THREE.ConeGeometry(6.5, 18, 12),
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.3,
      roughness: 0.45
    }),
    coneCount
  );
  const coneStripes = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(3.4, 4.7, 4.5, 12),
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe2e8f0,
      emissiveIntensity: 0.4
    }),
    coneCount
  );
  HIGHWAY_OBSTACLES.forEach((obs, idx) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(obs.x, 1, obs.y);
    dummy.updateMatrix();
    coneBases.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(obs.x, 10, obs.y);
    dummy.updateMatrix();
    coneBodies.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(obs.x, 10, obs.y);
    dummy.updateMatrix();
    coneStripes.setMatrixAt(idx, dummy.matrix);
  });
  group.add(coneBases, coneBodies, coneStripes);

  // Instanced distant low-poly skyline silhouettes
  const towerCount = 24;
  const skylineInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.9,
      metalness: 0.2
    }),
    towerCount
  );
  const skylineGlowInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    towerCount / 2
  );
  const centerX = track.worldWidth / 2;
  const centerZ = track.worldHeight / 2;
  let glowIdx = 0;

  for (let i = 0; i < towerCount; i++) {
    const theta = (i / towerCount) * Math.PI * 2;
    const dist = 1250 + (i % 3) * 180;
    const bx = centerX + Math.cos(theta) * dist;
    const bz = centerZ + Math.sin(theta) * dist;
    const h = 140 + ((i * 67) % 240);
    const w = 70 + ((i * 31) % 60);

    dummy.position.set(bx, h / 2, bz);
    dummy.rotation.set(0, theta, 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    skylineInst.setMatrixAt(i, dummy.matrix);

    if (i % 2 === 0 && glowIdx < towerCount / 2) {
      dummy.position.set(bx, h - 18, bz);
      dummy.scale.set(w + 1, 6, w + 1);
      dummy.updateMatrix();
      skylineGlowInst.setMatrixAt(glowIdx++, dummy.matrix);
    }
  }
  group.add(skylineInst, skylineGlowInst);

  return {
    group,
    boostPadRings,
    update(timeSec: number) {
      const scale = 1 + Math.sin(timeSec * 5) * 0.1;
      for (const ring of boostPadRings) {
        ring.scale.set(scale, scale, 1);
      }
    },
    dispose() {
      for (const tex of textures) {
        tex.dispose();
      }
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }
  };
}
