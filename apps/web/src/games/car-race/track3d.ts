import * as THREE from 'three';
import type { TrackConfig } from '@gamehub/shared';

export interface BoostPadVisual {
  group: THREE.Group;
  chevron: THREE.Mesh;
}

export interface Track3DAssets {
  group: THREE.Group;
  boostPads: BoostPadVisual[];
  dispose: () => void;
}

let cachedAsphaltAlbedo: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;
let cachedGrassAlbedo: THREE.CanvasTexture | null = null;

function getAsphaltTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedAsphaltAlbedo && cachedAsphaltRoughness) {
    return { map: cachedAsphaltAlbedo, roughnessMap: cachedAsphaltRoughness };
  }

  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && rCtx) {
    // Weathered charcoal tarmac base (#2b2e33)
    aCtx.fillStyle = '#2b2e33';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, size, size);

    // Subtle longitudinal tire-wear tracks
    aCtx.fillStyle = 'rgba(22, 24, 28, 0.28)';
    aCtx.fillRect(0, 52, size, 34);
    aCtx.fillRect(0, 170, size, 34);

    // Deterministic mineral aggregate grain
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 4500; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const v = Math.floor(34 + rand() * 26);
      aCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      aCtx.fillRect(x, y, 2, 2);

      const rv = Math.floor(155 + rand() * 85);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 2);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 2);

  cachedAsphaltAlbedo = map;
  cachedAsphaltRoughness = roughnessMap;
  return { map, roughnessMap };
}

function getGrassTexture(): THREE.CanvasTexture {
  if (cachedGrassAlbedo) return cachedGrassAlbedo;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3b4935';
    ctx.fillRect(0, 0, size, size);

    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 3600; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const g = Math.floor(58 + rand() * 22);
      ctx.fillStyle = `rgb(${Math.floor(g * 0.78)},${g},${Math.floor(g * 0.7)})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  cachedGrassAlbedo = tex;
  return tex;
}

export function buildTrack3D(track: TrackConfig): Track3DAssets {
  const group = new THREE.Group();
  const { worldWidth, worldHeight, roadWidth, waypoints, checkpoints, boostPads } =
    track;
  const { map: asphaltMap, roughnessMap: asphaltRough } = getAsphaltTextures();
  const grassMap = getGrassTexture();

  // 1. Natural Olive Grass Terrain
  const groundGeo = new THREE.PlaneGeometry(worldWidth + 2400, worldHeight + 2400);
  const groundMat = new THREE.MeshStandardMaterial({
    map: grassMap,
    roughness: 0.94,
    metalness: 0.02
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(worldWidth / 2, 0, worldHeight / 2);
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Concrete Jersey Barriers around outer perimeter
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: 0x888c91,
    roughness: 0.85,
    metalness: 0.05
  });
  const jerseyCapMat = new THREE.MeshStandardMaterial({
    color: 0x70747a,
    roughness: 0.88
  });

  const wallThickness = 12;
  const wallHeight = 11;
  const walls: Array<{ x: number; z: number; w: number; d: number }> = [
    { x: worldWidth / 2, z: 6, w: worldWidth, d: wallThickness },
    { x: worldWidth / 2, z: worldHeight - 6, w: worldWidth, d: wallThickness },
    { x: 6, z: worldHeight / 2, w: wallThickness, d: worldHeight },
    { x: worldWidth - 6, z: worldHeight / 2, w: wallThickness, d: worldHeight }
  ];

  for (const w of walls) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(w.w, wallHeight, w.d),
      jerseyMat
    );
    wall.position.set(w.x, wallHeight / 2, w.z);
    group.add(wall);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(w.w, 2.5, w.d * 0.65),
      jerseyCapMat
    );
    cap.position.set(w.x, wallHeight + 1.2, w.z);
    group.add(cap);
  }

  // 3. Gravel Shoulders, Weathered Curbs, Charcoal Tarmac & Muted Lane Markings
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0x5c5449,
    roughness: 0.96,
    metalness: 0.02
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltMap,
    roughnessMap: asphaltRough,
    roughness: 0.78,
    metalness: 0.08
  });
  const redCurbMat = new THREE.MeshStandardMaterial({
    color: 0x9e3535,
    roughness: 0.82
  });
  const whiteCurbMat = new THREE.MeshStandardMaterial({
    color: 0xc8c8c8,
    roughness: 0.82
  });

  const gravelWidth = roadWidth + 56;
  const gravelRadius = gravelWidth / 2;
  const curbWidth = roadWidth + 20;
  const curbRadius = curbWidth / 2;
  const roadRadius = roadWidth / 2;

  const dashTransforms: Array<{ x: number; z: number; angle: number }> = [];

  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    const dx = b.x - a.x;
    const dz = b.y - a.y;
    const len = Math.hypot(dx, dz);
    if (len === 0) continue;

    const midX = (a.x + b.x) / 2;
    const midZ = (a.y + b.y) / 2;
    const segAngle = Math.atan2(dz, dx);

    // Gravel shoulder
    const gravelSeg = new THREE.Mesh(
      new THREE.PlaneGeometry(len, gravelWidth),
      gravelMat
    );
    gravelSeg.rotation.x = -Math.PI / 2;
    gravelSeg.rotation.z = -segAngle;
    gravelSeg.position.set(midX, 0.015, midZ);
    group.add(gravelSeg);

    const gravelDisc = new THREE.Mesh(
      new THREE.CircleGeometry(gravelRadius, 24),
      gravelMat
    );
    gravelDisc.rotation.x = -Math.PI / 2;
    gravelDisc.position.set(a.x, 0.014, a.y);
    group.add(gravelDisc);

    // Weathered curb base
    const curbSeg = new THREE.Mesh(
      new THREE.PlaneGeometry(len, curbWidth),
      whiteCurbMat
    );
    curbSeg.rotation.x = -Math.PI / 2;
    curbSeg.rotation.z = -segAngle;
    curbSeg.position.set(midX, 0.03, midZ);
    group.add(curbSeg);

    const cornerRing = new THREE.Mesh(
      new THREE.RingGeometry(roadRadius + 1, curbRadius, 24),
      i % 2 === 0 ? redCurbMat : whiteCurbMat
    );
    cornerRing.rotation.x = -Math.PI / 2;
    cornerRing.position.set(a.x, 0.04, a.y);
    group.add(cornerRing);

    // Charcoal tarmac road
    const roadSeg = new THREE.Mesh(
      new THREE.PlaneGeometry(len, roadWidth),
      asphaltMat
    );
    roadSeg.rotation.x = -Math.PI / 2;
    roadSeg.rotation.z = -segAngle;
    roadSeg.position.set(midX, 0.06, midZ);
    roadSeg.receiveShadow = true;
    group.add(roadSeg);

    const roadDisc = new THREE.Mesh(
      new THREE.CircleGeometry(roadRadius, 24),
      asphaltMat
    );
    roadDisc.rotation.x = -Math.PI / 2;
    roadDisc.position.set(a.x, 0.058, a.y);
    roadDisc.receiveShadow = true;
    group.add(roadDisc);

    // Dashed center line
    const dashLen = 22;
    const gapLen = 24;
    const step = dashLen + gapLen;
    const ux = dx / len;
    const uz = dz / len;
    for (let pos = 20; pos < len - 20; pos += step) {
      dashTransforms.push({
        x: a.x + ux * pos,
        z: a.y + uz * pos,
        angle: segAngle
      });
    }
  }

  if (dashTransforms.length > 0) {
    const dashGeo = new THREE.PlaneGeometry(22, 3.5);
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0xb8bcc2,
      roughness: 0.85
    });
    const dashInst = new THREE.InstancedMesh(
      dashGeo,
      dashMat,
      dashTransforms.length
    );
    const dummy = new THREE.Object3D();
    dashTransforms.forEach((d, idx) => {
      dummy.position.set(d.x, 0.078, d.z);
      dummy.rotation.set(-Math.PI / 2, 0, -d.angle);
      dummy.updateMatrix();
      dashInst.setMatrixAt(idx, dummy.matrix);
    });
    dashInst.instanceMatrix.needsUpdate = true;
    group.add(dashInst);
  }

  // 4. Steel-Truss Start/Finish Gantry & Checkered Line
  if (checkpoints.length > 0) {
    const startCp = checkpoints[0];
    const cols = 2;
    const rows = 10;
    const cellW = Math.max(10, startCp.width / cols);
    const cellH = startCp.height / rows;
    const startX = startCp.x - (cols * cellW) / 2;
    const startZ = startCp.y - startCp.height / 2;

    const whiteMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      roughness: 0.75
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.8
    });

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = new THREE.Mesh(
          new THREE.PlaneGeometry(cellW, cellH),
          (r + c) % 2 === 0 ? whiteMat : darkMat
        );
        cell.rotation.x = -Math.PI / 2;
        cell.position.set(
          startX + (c + 0.5) * cellW,
          0.085,
          startZ + (r + 0.5) * cellH
        );
        group.add(cell);
      }
    }

    const archSpan = roadWidth + 36;
    const archHeight = 66;
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x6c737d,
      metalness: 0.72,
      roughness: 0.38
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0x272b30,
      roughness: 0.65
    });

    const leftPillar = new THREE.Mesh(
      new THREE.BoxGeometry(8, archHeight, 8),
      steelMat
    );
    leftPillar.position.set(startCp.x, archHeight / 2, startCp.y - archSpan / 2);
    group.add(leftPillar);

    const rightPillar = new THREE.Mesh(
      new THREE.BoxGeometry(8, archHeight, 8),
      steelMat
    );
    rightPillar.position.set(startCp.x, archHeight / 2, startCp.y + archSpan / 2);
    group.add(rightPillar);

    const topBeam = new THREE.Mesh(
      new THREE.BoxGeometry(10, 12, archSpan + 10),
      steelMat
    );
    topBeam.position.set(startCp.x, archHeight, startCp.y);
    group.add(topBeam);

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(11, 8, archSpan - 12),
      bannerMat
    );
    banner.position.set(startCp.x, archHeight - 2, startCp.y);
    group.add(banner);
  }

  // 5. Realistic Painted Tarmac Boost Pads
  const boostPadVisuals: BoostPadVisual[] = [];
  const padPlateMat = new THREE.MeshStandardMaterial({
    color: 0x3f434a,
    roughness: 0.5,
    metalness: 0.45
  });
  const chevronMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0x92400e,
    emissiveIntensity: 0.35,
    roughness: 0.4
  });

  for (const pad of boostPads) {
    const padGroup = new THREE.Group();
    padGroup.position.set(pad.x, 0.085, pad.y);

    const plate = new THREE.Mesh(
      new THREE.CircleGeometry(pad.radius, 24),
      padPlateMat
    );
    plate.rotation.x = -Math.PI / 2;
    padGroup.add(plate);

    const chevron = new THREE.Mesh(
      new THREE.ConeGeometry(12, 22, 3),
      chevronMat
    );
    chevron.rotation.z = -Math.PI / 2;
    chevron.scale.set(0.25, 1, 1);
    chevron.position.y = 0.6;
    padGroup.add(chevron);

    group.add(padGroup);
    boostPadVisuals.push({ group: padGroup, chevron });
  }

  // 6. Instanced Realistic Trees (natural olive/forest canopies)
  const treePositions = [
    { x: 180, z: 120 },
    { x: 520, z: 95 },
    { x: 980, z: 105 },
    { x: 1420, z: 110 },
    { x: 1560, z: 320 },
    { x: 1575, z: 680 },
    { x: 1555, z: 1040 },
    { x: 1320, z: 1165 },
    { x: 820, z: 1170 },
    { x: 340, z: 1165 },
    { x: 85, z: 960 },
    { x: 75, z: 580 },
    { x: 90, z: 260 },
    { x: 640, z: 620 },
    { x: 920, z: 640 },
    { x: 1100, z: 540 }
  ];

  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(3.2, 4.5, 28, 7),
    new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.92 }),
    treePositions.length
  );
  const canopyInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(19, 1),
    new THREE.MeshStandardMaterial({ color: 0x2f4529, roughness: 0.88 }),
    treePositions.length
  );

  const dummy = new THREE.Object3D();
  treePositions.forEach((t, idx) => {
    const scale = 0.85 + (idx % 4) * 0.14;
    dummy.position.set(t.x, 14 * scale, t.z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, 34 * scale, t.z);
    dummy.scale.set(scale * 1.15, scale * 0.95, scale * 1.15);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(idx, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst, canopyInst);

  // 7. Instanced Muted Urban Buildings on Distant Horizon
  const buildingCount = 16;
  const buildingInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: 0x565d66,
      roughness: 0.85,
      metalness: 0.1
    }),
    buildingCount
  );

  for (let i = 0; i < buildingCount; i++) {
    const angle = (i / buildingCount) * Math.PI * 2;
    const dist = 1280 + (i % 3) * 190;
    const bx = worldWidth / 2 + Math.cos(angle) * dist;
    const bz = worldHeight / 2 + Math.sin(angle) * dist;
    const bw = 95 + (i % 4) * 35;
    const bd = 95 + ((i + 2) % 4) * 30;
    const bh = 160 + (i % 5) * 75;

    dummy.position.set(bx, bh / 2, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(bw, bh, bd);
    dummy.updateMatrix();
    buildingInst.setMatrixAt(i, dummy.matrix);
  }
  buildingInst.instanceMatrix.needsUpdate = true;
  group.add(buildingInst);

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return { group, boostPads: boostPadVisuals, dispose };
}
