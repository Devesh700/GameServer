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
let cachedGrassMap: THREE.CanvasTexture | null = null;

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
    cCtx.fillStyle = '#2a2d32';
    cCtx.fillRect(0, 0, 256, 256);

    rCtx.fillStyle = 'rgb(185, 185, 185)';
    rCtx.fillRect(0, 0, 256, 256);

    // Weathered aggregate tarmac grain
    for (let i = 0; i < 3200; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 34 + Math.floor(Math.random() * 22);
      cCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      cCtx.fillRect(x, y, 2, 2);

      const rv = 140 + Math.floor(Math.random() * 90);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }

    // Subtle worn tire-track polishing in lanes
    cCtx.fillStyle = 'rgba(24, 26, 30, 0.28)';
    cCtx.fillRect(0, 52, 256, 38);
    cCtx.fillRect(0, 166, 256, 38);
    rCtx.fillStyle = 'rgba(110, 110, 110, 0.4)';
    rCtx.fillRect(0, 52, 256, 38);
    rCtx.fillRect(0, 166, 256, 38);

    // Muted highway edge lines
    cCtx.fillStyle = 'rgba(215, 218, 222, 0.55)';
    cCtx.fillRect(0, 8, 256, 4);
    cCtx.fillRect(0, 244, 256, 4);

    // Muted dashed center highway line
    cCtx.fillStyle = 'rgba(212, 163, 72, 0.72)';
    cCtx.fillRect(16, 125, 92, 5);
    cCtx.fillRect(148, 125, 92, 5);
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

function getGrassTexture(): THREE.CanvasTexture {
  if (cachedGrassMap) return cachedGrassMap;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3a4634';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const g = 58 + Math.floor(Math.random() * 22);
      ctx.fillStyle = `rgb(${g - 10},${g},${g - 16})`;
      ctx.fillRect(x, y, 3, 3);
    }
  }
  cachedGrassMap = new THREE.CanvasTexture(canvas);
  cachedGrassMap.wrapS = THREE.RepeatWrapping;
  cachedGrassMap.wrapT = THREE.RepeatWrapping;
  cachedGrassMap.repeat.set(55, 55);
  return cachedGrassMap;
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
        ctx.fillStyle = even ? '#d8dce0' : '#1c1e22';
        ctx.fillRect(x, y, size, size);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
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

  // Natural muted grass terrain
  const grassMap = getGrassTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 5200),
    new THREE.MeshStandardMaterial({
      map: grassMap,
      roughness: 0.96,
      metalness: 0.0
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(track.worldWidth / 2, -0.05, track.worldHeight / 2);
  group.add(ground);

  // Gravel shoulder ribbon + corner discs
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0x5c5449,
    roughness: 0.95,
    metalness: 0.02
  });
  const cornerAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d32,
    roughness: 0.78,
    metalness: 0.08
  });
  const wpCount = track.waypoints.length;
  const shoulderDiscs = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(track.roadWidth / 2 + 16, track.roadWidth / 2 + 16, 0.02, 24),
    gravelMat,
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
    shoulderDiscs.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(wp.x, 0.03, wp.y);
    dummy.updateMatrix();
    roadDiscs.setMatrixAt(idx, dummy.matrix);
  });
  group.add(shoulderDiscs, roadDiscs);

  const shoulderMesh = new THREE.Mesh(
    buildRibbonGeometry(track.waypoints, track.roadWidth + 32, 0.02, 0.02),
    gravelMat
  );
  group.add(shoulderMesh);

  // Main weathered tarmac highway ribbon
  const { map: asphaltMap, roughnessMap: asphaltRough } = getAsphaltTextures();
  const roadMesh = new THREE.Mesh(
    buildRibbonGeometry(track.waypoints, track.roadWidth, 0.05, 0.018),
    new THREE.MeshStandardMaterial({
      map: asphaltMap,
      roughnessMap: asphaltRough,
      roughness: 0.82,
      metalness: 0.08
    })
  );
  group.add(roadMesh);

  // Galvanized steel guardrails & instanced posts
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x8b929a,
    metalness: 0.72,
    roughness: 0.35
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x5c626a,
    metalness: 0.65,
    roughness: 0.45
  });

  const pts = track.waypoints;
  const railOffset = track.roadWidth / 2 + 16;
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
        new THREE.BoxGeometry(Math.max(10, len - 24), 2.2, 1.4),
        railMat
      );
      rail.position.set(midX, 3.2, midZ);
      rail.rotation.y = -angle;
      group.add(rail);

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

  const postInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.6, 5, 1.6),
    postMat,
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

  // Instanced galvanized highway light poles
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b5,
    emissive: 0xffd296,
    emissiveIntensity: 0.45,
    roughness: 0.3
  });
  const polesInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.8, 1.1, 34, 8),
    postMat,
    lightTransforms.length
  );
  const armsInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(10, 0.9, 0.9),
    postMat,
    lightTransforms.length
  );
  const lampsInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(4.5, 1.0, 2.6),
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

  // Steel-truss Start/Finish Gantry at checkpoint 0
  const startCp = track.checkpoints[0];
  if (startCp) {
    const checkTex = createCheckeredTexture();
    textures.push(checkTex);

    const lineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, track.roadWidth),
      new THREE.MeshStandardMaterial({ map: checkTex, roughness: 0.85 })
    );
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.position.set(startCp.x, 0.12, startCp.y);
    group.add(lineMesh);

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x6c737d,
      metalness: 0.75,
      roughness: 0.38
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0x26292e,
      roughness: 0.6,
      metalness: 0.2
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      roughness: 0.45
    });

    const halfSpan = track.roadWidth / 2 + 14;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(5, 46, 5), steelMat);
      pillar.position.set(startCp.x, 23, startCp.y + side * halfSpan);
      group.add(pillar);
    }

    const crossbar = new THREE.Mesh(
      new THREE.BoxGeometry(7, 9, halfSpan * 2 + 8),
      bannerMat
    );
    crossbar.position.set(startCp.x, 45, startCp.y);
    group.add(crossbar);

    const accentStripe = new THREE.Mesh(
      new THREE.BoxGeometry(7.4, 2.2, halfSpan * 2 + 4),
      accentMat
    );
    accentStripe.position.set(startCp.x, 41.5, startCp.y);
    group.add(accentStripe);
  }

  // Subtle tarmac nitro-pad markers
  const padCoreMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.5,
    transparent: true,
    opacity: 0.75
  });
  const padRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide
  });

  for (const pad of track.boostPads) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(pad.radius * 0.68, pad.radius * 0.68, 0.2, 24),
      padCoreMat
    );
    disc.position.set(pad.x, 0.14, pad.y);
    group.add(disc);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(pad.radius * 0.75, pad.radius * 0.92, 28),
      padRingMat
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pad.x, 0.18, pad.y);
    group.add(ring);
    boostPadRings.push(ring);
  }

  // Instanced realistic orange/white traffic cones
  const coneCount = HIGHWAY_OBSTACLES.length;
  const coneBases = new THREE.InstancedMesh(
    new THREE.BoxGeometry(15, 2, 15),
    new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.9 }),
    coneCount
  );
  const coneBodies = new THREE.InstancedMesh(
    new THREE.ConeGeometry(6.2, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0xd95b16, roughness: 0.55 }),
    coneCount
  );
  const coneStripes = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(3.2, 4.5, 4.5, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.4 }),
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

  // Instanced realistic trees & muted urban buildings in the distance
  const centerX = track.worldWidth / 2;
  const centerZ = track.worldHeight / 2;

  const treeCount = 26;
  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(2.2, 3.2, 22, 6),
    new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.95 }),
    treeCount
  );
  const foliageInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(16, 46, 7),
    new THREE.MeshStandardMaterial({ color: 0x2f3e2c, roughness: 0.9 }),
    treeCount
  );
  for (let i = 0; i < treeCount; i++) {
    const theta = (i / treeCount) * Math.PI * 2 + 0.12;
    const dist = 940 + (i % 4) * 90;
    const tx = centerX + Math.cos(theta) * dist;
    const tz = centerZ + Math.sin(theta) * dist;
    const scale = 0.85 + (i % 3) * 0.25;

    dummy.position.set(tx, 11 * scale, tz);
    dummy.rotation.set(0, theta, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 34 * scale, tz);
    dummy.updateMatrix();
    foliageInst.setMatrixAt(i, dummy.matrix);
  }
  group.add(trunkInst, foliageInst);

  const towerCount = 20;
  const skylineInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: 0x5c6168,
      roughness: 0.85,
      metalness: 0.15
    }),
    towerCount
  );
  for (let i = 0; i < towerCount; i++) {
    const theta = (i / towerCount) * Math.PI * 2;
    const dist = 1350 + (i % 3) * 170;
    const bx = centerX + Math.cos(theta) * dist;
    const bz = centerZ + Math.sin(theta) * dist;
    const h = 130 + ((i * 67) % 210);
    const w = 75 + ((i * 31) % 55);

    dummy.position.set(bx, h / 2, bz);
    dummy.rotation.set(0, theta, 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    skylineInst.setMatrixAt(i, dummy.matrix);
  }
  group.add(skylineInst);

  return {
    group,
    boostPadRings,
    update(timeSec: number) {
      const scale = 1 + Math.sin(timeSec * 4) * 0.08;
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
