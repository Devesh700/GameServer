import * as THREE from 'three';
import type { TrackConfig } from '@gamehub/shared';

export type CarRaceMapId = 'coastal-highway' | 'alpine-pass' | 'city-circuit';

export interface MapAtmosphere {
  skyTop: string;
  skyHorizon: string;
  fogColor: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
}

export interface BoostPadVisual {
  group: THREE.Group;
  chevron: THREE.Mesh;
}

export interface Track3DAssets {
  group: THREE.Group;
  boostPads: BoostPadVisual[];
  atmosphere: MapAtmosphere;
  dispose: () => void;
}

let cachedAsphaltAlbedo: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;
let cachedGrassAlbedo: THREE.CanvasTexture | null = null;

export function getMapAtmosphere(mapId: CarRaceMapId): MapAtmosphere {
  switch (mapId) {
    case 'coastal-highway':
      return {
        skyTop: '#4e84b8',
        skyHorizon: '#c5d9ea',
        fogColor: 0xc0d4e5,
        sunColor: 0xfff5e4,
        sunIntensity: 1.85,
        hemiSky: 0xa6c8e8,
        hemiGround: 0x5c5446
      };
    case 'alpine-pass':
      return {
        skyTop: '#5b7fa6',
        skyHorizon: '#c8d6e2',
        fogColor: 0xc2d1de,
        sunColor: 0xfff2dc,
        sunIntensity: 1.75,
        hemiSky: 0xa8c0d8,
        hemiGround: 0x3b4935
      };
    case 'city-circuit':
    default:
      return {
        skyTop: '#6c849e',
        skyHorizon: '#b8c4d0',
        fogColor: 0xb4c0cc,
        sunColor: 0xfff0db,
        sunIntensity: 1.65,
        hemiSky: 0x9ab0c7,
        hemiGround: 0x3a3d42
      };
  }
}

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
    aCtx.fillStyle = '#2b2e33';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#c4c4c4';
    rCtx.fillRect(0, 0, size, size);

    // Subtle longitudinal tire-wear grooves
    aCtx.fillStyle = 'rgba(18, 20, 24, 0.32)';
    aCtx.fillRect(46, 0, 38, size);
    aCtx.fillRect(172, 0, 38, size);

    rCtx.fillStyle = '#9c9c9c';
    rCtx.fillRect(46, 0, 38, size);
    rCtx.fillRect(172, 0, 38, size);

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

      const rv = Math.floor(150 + rand() * 90);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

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

/**
 * Builds a closed ribbon BufferGeometry along a CatmullRomCurve3 spline.
 */
function buildSplineRibbon(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  width: number,
  yHeight: number,
  uvRepeatLength: number,
  alternatingCurbColors = false
): THREE.BufferGeometry {
  const halfW = width / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const totalLen = curve.getLength();
  const cRed = new THREE.Color(0x9e3535);
  const cWhite = new THREE.Color(0xc8c8c8);

  for (let i = 0; i <= segments; i++) {
    const t = (i % segments) / segments;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const nx = -tan.z;
    const nz = tan.x;

    positions.push(
      pt.x - nx * halfW,
      yHeight,
      pt.z - nz * halfW,
      pt.x + nx * halfW,
      yHeight,
      pt.z + nz * halfW
    );
    normals.push(0, 1, 0, 0, 1, 0);

    const vCoord = (i / segments) * (totalLen / uvRepeatLength);
    uvs.push(0, vCoord, 1, vCoord);

    if (alternatingCurbColors) {
      const col = Math.floor(i / 2) % 2 === 0 ? cRed : cWhite;
      colors.push(col.r, col.g, col.b, col.r, col.g, col.b);
    }

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (alternatingCurbColors) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  return geo;
}

export function buildTrack3D(
  track: TrackConfig,
  mapId: CarRaceMapId = 'city-circuit'
): Track3DAssets {
  const group = new THREE.Group();
  const { worldWidth, worldHeight, roadWidth, waypoints, checkpoints, boostPads } =
    track;
  const atmosphere = getMapAtmosphere(mapId);
  const { map: asphaltMap, roughnessMap: asphaltRough } = getAsphaltTextures();
  const grassMap = getGrassTexture();

  // 1. Base Ground Plane (map-appropriate terrain tint)
  const groundColor =
    mapId === 'coastal-highway'
      ? 0xa89b7e
      : mapId === 'alpine-pass'
        ? 0x3b4935
        : 0x364136;

  const groundGeo = new THREE.PlaneGeometry(worldWidth + 2800, worldHeight + 2800);
  const groundMat = new THREE.MeshStandardMaterial({
    color: groundColor,
    map: mapId === 'coastal-highway' ? null : grassMap,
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
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(w.w, 2.5, w.d * 0.65),
      jerseyCapMat
    );
    cap.position.set(w.x, wallHeight + 1.2, w.z);
    group.add(cap);
  }

  // 3. Smooth CatmullRomCurve3 Spline Track
  const curvePts = waypoints.map((wp) => new THREE.Vector3(wp.x, 0, wp.y));
  const curve = new THREE.CatmullRomCurve3(curvePts, true, 'centripetal', 0.5);
  const splineSegments = 220;

  // Gravel shoulder ribbon
  const gravelGeo = buildSplineRibbon(
    curve,
    splineSegments,
    roadWidth + 58,
    0.015,
    120
  );
  const gravelMat = new THREE.MeshStandardMaterial({
    color: mapId === 'coastal-highway' ? 0x8f826b : 0x5c5449,
    roughness: 0.96,
    metalness: 0.02
  });
  const gravelMesh = new THREE.Mesh(gravelGeo, gravelMat);
  gravelMesh.receiveShadow = true;
  group.add(gravelMesh);

  // Alternating Red/White Curb ribbon
  const curbGeo = buildSplineRibbon(
    curve,
    splineSegments,
    roadWidth + 18,
    0.032,
    80,
    true
  );
  const curbMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82
  });
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  // Weathered Charcoal Tarmac ribbon
  const roadGeo = buildSplineRibbon(
    curve,
    splineSegments,
    roadWidth,
    0.055,
    90
  );
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltMap,
    roughnessMap: asphaltRough,
    roughness: 0.72,
    metalness: 0.12,
    envMapIntensity: 0.75
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Instanced Center Dashed Lane Markings along spline
  const dashCount = 96;
  const dashInst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(18, 3.2),
    new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.85 }),
    dashCount
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i++) {
    const t = i / dashCount;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const angle = Math.atan2(tan.z, tan.x);
    dummy.position.set(pt.x, 0.075, pt.z);
    dummy.rotation.set(-Math.PI / 2, 0, -angle);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  }
  dashInst.instanceMatrix.needsUpdate = true;
  group.add(dashInst);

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
      metalness: 0.76,
      roughness: 0.34
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0x22262b,
      roughness: 0.65
    });

    const leftPillar = new THREE.Mesh(
      new THREE.BoxGeometry(8, archHeight, 8),
      steelMat
    );
    leftPillar.position.set(startCp.x, archHeight / 2, startCp.y - archSpan / 2);
    leftPillar.castShadow = true;
    group.add(leftPillar);

    const rightPillar = new THREE.Mesh(
      new THREE.BoxGeometry(8, archHeight, 8),
      steelMat
    );
    rightPillar.position.set(startCp.x, archHeight / 2, startCp.y + archSpan / 2);
    rightPillar.castShadow = true;
    group.add(rightPillar);

    const topBeam = new THREE.Mesh(
      new THREE.BoxGeometry(10, 12, archSpan + 10),
      steelMat
    );
    topBeam.position.set(startCp.x, archHeight, startCp.y);
    topBeam.castShadow = true;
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

  // 6. Map-Specific Environments
  if (mapId === 'coastal-highway') {
    // Reflective Ocean Water Plane on north/right flank
    const waterGeo = new THREE.PlaneGeometry(4200, 1800);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x1e5c78,
      metalness: 0.9,
      roughness: 0.08,
      envMapIntensity: 1.45
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(worldWidth / 2, 0.25, -920);
    group.add(water);

    // Coastal Rocky Cliffs on opposite horizon
    const cliffCount = 12;
    const cliffInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0x7c7163, roughness: 0.92 }),
      cliffCount
    );
    for (let i = 0; i < cliffCount; i++) {
      dummy.position.set(-200 + i * 190, 60, worldHeight + 320 + (i % 3) * 80);
      dummy.rotation.set(0, i * 0.6, 0);
      dummy.scale.set(140, 120 + (i % 4) * 45, 110);
      dummy.updateMatrix();
      cliffInst.setMatrixAt(i, dummy.matrix);
    }
    cliffInst.instanceMatrix.needsUpdate = true;
    group.add(cliffInst);

    // Coastal Palm/Cypress Trees
    const palmCoords = [
      { x: 240, z: 90 },
      { x: 640, z: 85 },
      { x: 1080, z: 90 },
      { x: 1460, z: 110 },
      { x: 1560, z: 420 },
      { x: 1565, z: 860 },
      { x: 1180, z: 1165 },
      { x: 680, z: 1165 },
      { x: 220, z: 1150 },
      { x: 80, z: 720 },
      { x: 650, z: 620 },
      { x: 1020, z: 620 }
    ];
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(2.2, 3.6, 44, 7),
      new THREE.MeshStandardMaterial({ color: 0x6b5340, roughness: 0.9 }),
      palmCoords.length
    );
    const frondInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(22, 16, 7),
      new THREE.MeshStandardMaterial({ color: 0x3f6234, roughness: 0.85 }),
      palmCoords.length
    );
    palmCoords.forEach((p, idx) => {
      dummy.position.set(p.x, 22, p.z);
      dummy.rotation.set(0, idx * 0.8, 0.06);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + 2, 46, p.z);
      dummy.rotation.set(0, idx * 0.8, 0);
      dummy.updateMatrix();
      frondInst.setMatrixAt(idx, dummy.matrix);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    frondInst.instanceMatrix.needsUpdate = true;
    group.add(trunkInst, frondInst);
  } else if (mapId === 'alpine-pass') {
    // Layered Mountain Ridges around perimeter
    const peakCount = 20;
    const peakInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 6),
      new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.9 }),
      peakCount
    );
    const snowInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.45, 0.35, 6),
      new THREE.MeshStandardMaterial({ color: 0xdce4ec, roughness: 0.78 }),
      peakCount
    );
    for (let i = 0; i < peakCount; i++) {
      const a = (i / peakCount) * Math.PI * 2;
      const dist = 1220 + (i % 3) * 210;
      const px = worldWidth / 2 + Math.cos(a) * dist;
      const pz = worldHeight / 2 + Math.sin(a) * dist;
      const h = 380 + (i % 4) * 120;
      const r = 240 + (i % 3) * 70;

      dummy.position.set(px, h / 2, pz);
      dummy.rotation.set(0, i * 0.5, 0);
      dummy.scale.set(r, h, r);
      dummy.updateMatrix();
      peakInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, h * 0.84, pz);
      dummy.updateMatrix();
      snowInst.setMatrixAt(i, dummy.matrix);
    }
    peakInst.instanceMatrix.needsUpdate = true;
    snowInst.instanceMatrix.needsUpdate = true;
    group.add(peakInst, snowInst);

    // Pine Forest
    const pineCoords = [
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
    const pineTrunk = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(2.5, 3.5, 18, 6),
      new THREE.MeshStandardMaterial({ color: 0x453527, roughness: 0.92 }),
      pineCoords.length
    );
    const pineCone = new THREE.InstancedMesh(
      new THREE.ConeGeometry(16, 44, 7),
      new THREE.MeshStandardMaterial({ color: 0x263f27, roughness: 0.88 }),
      pineCoords.length
    );
    pineCoords.forEach((p, idx) => {
      const s = 0.85 + (idx % 4) * 0.14;
      dummy.position.set(p.x, 9 * s, p.z);
      dummy.rotation.set(0, idx * 0.6, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      pineTrunk.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, 34 * s, p.z);
      dummy.updateMatrix();
      pineCone.setMatrixAt(idx, dummy.matrix);
    });
    pineTrunk.instanceMatrix.needsUpdate = true;
    pineCone.instanceMatrix.needsUpdate = true;
    group.add(pineTrunk, pineCone);
  } else {
    // City Circuit: Glass-and-concrete skyscrapers reflecting sky + stadium floodlights
    const buildingCount = 18;
    const glassInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x4b5b6b,
        metalness: 0.85,
        roughness: 0.14,
        envMapIntensity: 1.35
      }),
      buildingCount
    );
    for (let i = 0; i < buildingCount; i++) {
      const a = (i / buildingCount) * Math.PI * 2;
      const dist = 1240 + (i % 3) * 190;
      const bx = worldWidth / 2 + Math.cos(a) * dist;
      const bz = worldHeight / 2 + Math.sin(a) * dist;
      const bw = 95 + (i % 4) * 35;
      const bd = 95 + ((i + 2) % 4) * 30;
      const bh = 210 + (i % 5) * 95;

      dummy.position.set(bx, bh / 2, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      glassInst.setMatrixAt(i, dummy.matrix);
    }
    glassInst.instanceMatrix.needsUpdate = true;
    group.add(glassInst);

    // Stadium Floodlight Towers
    const towerCoords = [
      { x: 400, z: 110 },
      { x: 1150, z: 110 },
      { x: 1555, z: 650 },
      { x: 1150, z: 1165 },
      { x: 400, z: 1165 },
      { x: 80, z: 650 }
    ];
    const mastInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(2.5, 3.8, 82, 8),
      new THREE.MeshStandardMaterial({ color: 0x525860, metalness: 0.7, roughness: 0.4 }),
      towerCoords.length
    );
    const bankInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(16, 6, 8),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xfff4e0,
        emissiveIntensity: 1.1
      }),
      towerCoords.length
    );
    towerCoords.forEach((p, idx) => {
      dummy.position.set(p.x, 41, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mastInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, 83, p.z);
      dummy.updateMatrix();
      bankInst.setMatrixAt(idx, dummy.matrix);
    });
    mastInst.instanceMatrix.needsUpdate = true;
    bankInst.instanceMatrix.needsUpdate = true;
    group.add(mastInst, bankInst);
  }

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

  return { group, boostPads: boostPadVisuals, atmosphere, dispose };
}
