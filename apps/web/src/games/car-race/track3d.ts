import * as THREE from 'three';
import type { TrackConfig } from '@gamehub/shared';

export interface BoostPadVisual {
  group: THREE.Group;
  chevron: THREE.Mesh;
  ring: THREE.Mesh;
  halo: THREE.Mesh;
}

export interface Track3DAssets {
  group: THREE.Group;
  boostPads: BoostPadVisual[];
  dispose: () => void;
}

let cachedAsphaltAlbedo: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;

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
    aCtx.fillStyle = '#1b2434';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#b8b8b8';
    rCtx.fillRect(0, 0, size, size);

    // Deterministic micro-grain aggregate
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 4200; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const v = Math.floor(20 + rand() * 34);
      aCtx.fillStyle = `rgb(${v},${v + 6},${v + 16})`;
      aCtx.fillRect(x, y, 2, 2);

      const rv = Math.floor(145 + rand() * 95);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 2);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(8, 2);

  cachedAsphaltAlbedo = map;
  cachedAsphaltRoughness = roughnessMap;
  return { map, roughnessMap };
}

export function buildTrack3D(track: TrackConfig): Track3DAssets {
  const group = new THREE.Group();
  const { worldWidth, worldHeight, roadWidth, waypoints, checkpoints, boostPads } =
    track;
  const { map: asphaltMap, roughnessMap: asphaltRough } = getAsphaltTextures();

  // 1. Ground / Off-track terrain
  const groundGeo = new THREE.PlaneGeometry(worldWidth + 1800, worldHeight + 1800);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x0c1b12,
    roughness: 0.95,
    metalness: 0.05
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(worldWidth / 2, 0, worldHeight / 2);
  ground.receiveShadow = true;
  group.add(ground);

  // Subtle turf grid
  const gridHelper = new THREE.GridHelper(
    Math.max(worldWidth, worldHeight),
    24,
    0x1b3b24,
    0x132a1b
  );
  gridHelper.position.set(worldWidth / 2, 0.015, worldHeight / 2);
  group.add(gridHelper);

  // 2. Hard outer boundary barrier
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.5,
    metalness: 0.6
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.45,
    roughness: 0.4
  });

  const wallThickness = 14;
  const wallHeight = 14;
  const walls: Array<{ x: number; z: number; w: number; d: number }> = [
    { x: worldWidth / 2, z: 7, w: worldWidth, d: wallThickness },
    { x: worldWidth / 2, z: worldHeight - 7, w: worldWidth, d: wallThickness },
    { x: 7, z: worldHeight / 2, w: wallThickness, d: worldHeight },
    { x: worldWidth - 7, z: worldHeight / 2, w: wallThickness, d: worldHeight }
  ];

  for (const w of walls) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(w.w, wallHeight, w.d),
      barrierMat
    );
    wall.position.set(w.x, wallHeight / 2, w.z);
    group.add(wall);

    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(w.w, 3, w.d + 2),
      stripeMat
    );
    rail.position.set(w.x, wallHeight - 2, w.z);
    group.add(rail);
  }

  // 3. Road Curbs, Asphalt Road (textured), and Instanced Dashed Markings
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.85,
    metalness: 0.1
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltMap,
    roughnessMap: asphaltRough,
    roughness: 0.72,
    metalness: 0.18
  });
  const redCurbMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.6
  });
  const whiteCurbMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.6
  });

  const curbWidth = roadWidth + 24;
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

    const curbSeg = new THREE.Mesh(
      new THREE.PlaneGeometry(len, curbWidth),
      curbMat
    );
    curbSeg.rotation.x = -Math.PI / 2;
    curbSeg.rotation.z = -segAngle;
    curbSeg.position.set(midX, 0.03, midZ);
    group.add(curbSeg);

    const curbDisc = new THREE.Mesh(
      new THREE.CircleGeometry(curbRadius, 24),
      curbMat
    );
    curbDisc.rotation.x = -Math.PI / 2;
    curbDisc.position.set(a.x, 0.028, a.y);
    group.add(curbDisc);

    const cornerRing = new THREE.Mesh(
      new THREE.RingGeometry(roadRadius + 2, curbRadius - 1, 24),
      i % 2 === 0 ? redCurbMat : whiteCurbMat
    );
    cornerRing.rotation.x = -Math.PI / 2;
    cornerRing.position.set(a.x, 0.045, a.y);
    group.add(cornerRing);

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

    // Collect dashed center line transforms for InstancedMesh
    const dashLen = 22;
    const gapLen = 22;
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
    const dashGeo = new THREE.PlaneGeometry(22, 4);
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x475569,
      emissiveIntensity: 0.28,
      roughness: 0.6
    });
    const dashInst = new THREE.InstancedMesh(
      dashGeo,
      dashMat,
      dashTransforms.length
    );
    const dummy = new THREE.Object3D();
    dashTransforms.forEach((d, idx) => {
      dummy.position.set(d.x, 0.08, d.z);
      dummy.rotation.set(-Math.PI / 2, 0, -d.angle);
      dummy.updateMatrix();
      dashInst.setMatrixAt(idx, dummy.matrix);
    });
    dashInst.instanceMatrix.needsUpdate = true;
    group.add(dashInst);
  }

  // 4. Glowing Start/Finish Arch & Checkered Line
  if (checkpoints.length > 0) {
    const startCp = checkpoints[0];
    const cols = 2;
    const rows = 10;
    const cellW = Math.max(10, startCp.width / cols);
    const cellH = startCp.height / rows;
    const startX = startCp.x - (cols * cellW) / 2;
    const startZ = startCp.y - startCp.height / 2;

    const whiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.4
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.5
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

    const archSpan = roadWidth + 32;
    const archHeight = 68;
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.7,
      roughness: 0.3
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5
    });

    const leftPillar = new THREE.Mesh(
      new THREE.BoxGeometry(10, archHeight, 10),
      pillarMat
    );
    leftPillar.position.set(startCp.x, archHeight / 2, startCp.y - archSpan / 2);
    group.add(leftPillar);

    const rightPillar = new THREE.Mesh(
      new THREE.BoxGeometry(10, archHeight, 10),
      pillarMat
    );
    rightPillar.position.set(startCp.x, archHeight / 2, startCp.y + archSpan / 2);
    group.add(rightPillar);

    const topBeam = new THREE.Mesh(
      new THREE.BoxGeometry(14, 14, archSpan + 12),
      pillarMat
    );
    topBeam.position.set(startCp.x, archHeight, startCp.y);
    group.add(topBeam);

    const glowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(16, 4, archSpan + 6),
      glowMat
    );
    glowStrip.position.set(startCp.x, archHeight - 6, startCp.y);
    group.add(glowStrip);
  }

  // Checkpoint gate posts
  const cpPostMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.75
  });
  for (let i = 1; i < checkpoints.length; i++) {
    const cp = checkpoints[i];
    const isHorizontal = cp.width > cp.height;
    const offset = isHorizontal ? cp.width / 2 : cp.height / 2;

    const postA = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 3, 28, 10),
      cpPostMat
    );
    const postB = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 3, 28, 10),
      cpPostMat
    );

    if (isHorizontal) {
      postA.position.set(cp.x - offset, 14, cp.y);
      postB.position.set(cp.x + offset, 14, cp.y);
    } else {
      postA.position.set(cp.x, 14, cp.y - offset);
      postB.position.set(cp.x, 14, cp.y + offset);
    }
    group.add(postA, postB);
  }

  // 5. Glowing 3D Boost Pads with Additive Halo
  const boostPadVisuals: BoostPadVisual[] = [];
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.6,
    side: THREE.DoubleSide
  });
  const padBaseMat = new THREE.MeshStandardMaterial({
    color: 0x083344,
    emissive: 0x0e7490,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.85
  });
  const chevronMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.7
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.25,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  for (const pad of boostPads) {
    const padGroup = new THREE.Group();
    padGroup.position.set(pad.x, 0.09, pad.y);

    const base = new THREE.Mesh(
      new THREE.CircleGeometry(pad.radius, 24),
      padBaseMat
    );
    base.rotation.x = -Math.PI / 2;
    padGroup.add(base);

    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(pad.radius * 1.45, 24),
      haloMat
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.01;
    padGroup.add(halo);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(pad.radius - 5, pad.radius, 24),
      ringMat
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    padGroup.add(ring);

    const chevron = new THREE.Mesh(
      new THREE.ConeGeometry(12, 22, 3),
      chevronMat
    );
    chevron.rotation.z = -Math.PI / 2;
    chevron.scale.set(0.3, 1, 1);
    chevron.position.y = 2.5;
    padGroup.add(chevron);

    group.add(padGroup);
    boostPadVisuals.push({ group: padGroup, chevron, ring, halo });
  }

  // 6. Instanced Roadside Light Pylons
  const pylonPositions = [
    { x: 350, z: 130 },
    { x: 800, z: 130 },
    { x: 1250, z: 130 },
    { x: 1550, z: 450 },
    { x: 1550, z: 850 },
    { x: 1250, z: 1150 },
    { x: 750, z: 1150 },
    { x: 300, z: 1150 },
    { x: 70, z: 800 },
    { x: 70, z: 450 }
  ];

  const poleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(2.5, 3.5, 65, 8),
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.6,
      roughness: 0.4
    }),
    pylonPositions.length
  );
  const lampInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(10, 4, 10),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x7dd3fc,
      emissiveIntensity: 1.9
    }),
    pylonPositions.length
  );

  const dummy = new THREE.Object3D();
  pylonPositions.forEach((p, idx) => {
    dummy.position.set(p.x, 32.5, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 66, p.z);
    dummy.updateMatrix();
    lampInst.setMatrixAt(idx, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  lampInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, lampInst);

  // 7. Instanced Distant Low-Poly Skyline Silhouettes
  const skylineCount = 18;
  const towerInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.9,
      metalness: 0.2
    }),
    skylineCount
  );
  const crownInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75
    }),
    skylineCount
  );

  for (let i = 0; i < skylineCount; i++) {
    const angle = (i / skylineCount) * Math.PI * 2;
    const dist = 1150 + (i % 3) * 180;
    const bx = worldWidth / 2 + Math.cos(angle) * dist;
    const bz = worldHeight / 2 + Math.sin(angle) * dist;
    const bw = 90 + (i % 4) * 35;
    const bd = 90 + ((i + 2) % 4) * 30;
    const bh = 180 + (i % 5) * 90;

    dummy.position.set(bx, bh / 2, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(bw, bh, bd);
    dummy.updateMatrix();
    towerInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(bx, bh - 8, bz);
    dummy.scale.set(bw + 4, 6, bd + 4);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  }
  towerInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  group.add(towerInst, crownInst);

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
