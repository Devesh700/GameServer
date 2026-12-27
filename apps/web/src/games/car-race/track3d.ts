import * as THREE from 'three';
import type { TrackConfig, Vec2 } from '@gamehub/shared';

export type CarRaceMapId = 'coastal-highway' | 'alpine-pass' | 'city-circuit';

export interface MapAtmosphere {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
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
let cachedAsphaltBump: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;
let cachedGrassAlbedo: THREE.CanvasTexture | null = null;

export function getMapAtmosphere(mapId: CarRaceMapId): MapAtmosphere {
  // Moonlit twilight/night atmosphere so headlights, taillights & clearcoat shine
  switch (mapId) {
    case 'coastal-highway':
      return {
        skyTop: new THREE.Color(0x060c1a),
        skyHorizon: new THREE.Color(0x162642),
        fogColor: 0x132238,
        sunColor: 0xb8d0f0,
        sunIntensity: 1.25,
        hemiSky: 0x4b6a96,
        hemiGround: 0x1b222c
      };
    case 'alpine-pass':
      return {
        skyTop: new THREE.Color(0x070e1c),
        skyHorizon: new THREE.Color(0x1b2c44),
        fogColor: 0x17263a,
        sunColor: 0xc2d8f5,
        sunIntensity: 1.2,
        hemiSky: 0x526f99,
        hemiGround: 0x1a241f
      };
    case 'city-circuit':
    default:
      return {
        skyTop: new THREE.Color(0x080d18),
        skyHorizon: new THREE.Color(0x1a2538),
        fogColor: 0x152030,
        sunColor: 0xc4d4eb,
        sunIntensity: 1.2,
        hemiSky: 0x4d6487,
        hemiGround: 0x1c1f24
      };
  }
}

function getAsphaltTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedAsphaltAlbedo && cachedAsphaltBump && cachedAsphaltRoughness) {
    return {
      map: cachedAsphaltAlbedo,
      bumpMap: cachedAsphaltBump,
      roughnessMap: cachedAsphaltRoughness
    };
  }

  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && bCtx && rCtx) {
    aCtx.fillStyle = '#26292e';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#bdbdbd';
    rCtx.fillRect(0, 0, size, size);

    // Subtle longitudinal tire-wear grooves
    aCtx.fillStyle = 'rgba(14, 16, 20, 0.36)';
    aCtx.fillRect(46, 0, 38, size);
    aCtx.fillRect(172, 0, 38, size);

    rCtx.fillStyle = '#8e8e8e';
    rCtx.fillRect(46, 0, 38, size);
    rCtx.fillRect(172, 0, 38, size);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 4800; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const v = Math.floor(28 + rand() * 26);
      aCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      aCtx.fillRect(x, y, 2, 2);

      const bv = Math.floor(90 + rand() * 95);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 2, 2);

      const rv = Math.floor(140 + rand() * 95);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  cachedAsphaltAlbedo = map;
  cachedAsphaltBump = bumpMap;
  cachedAsphaltRoughness = roughnessMap;
  return { map, bumpMap, roughnessMap };
}

function getGrassTexture(): THREE.CanvasTexture {
  if (cachedGrassAlbedo) return cachedGrassAlbedo;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#253124';
    ctx.fillRect(0, 0, size, size);

    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 3600; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const g = Math.floor(38 + rand() * 18);
      ctx.fillStyle = `rgb(${Math.floor(g * 0.78)},${g},${Math.floor(g * 0.72)})`;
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

function pointToSegmentDistSq(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const px = p.x - a.x;
    const py = p.y - a.y;
    return px * px + py * py;
  }
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq)
  );
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const distX = p.x - projX;
  const distY = p.y - projY;
  return distX * distX + distY * distY;
}

function isNearRoad(
  x: number,
  z: number,
  waypoints: Vec2[],
  minDist: number
): boolean {
  const minDistSq = minDist * minDist;
  const p = { x, y: z };
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    if (pointToSegmentDistSq(p, a, b) < minDistSq) {
      return true;
    }
  }
  return false;
}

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
  const {
    map: asphaltMap,
    bumpMap: asphaltBump,
    roughnessMap: asphaltRough
  } = getAsphaltTextures();
  const grassMap = getGrassTexture();

  // 1. Base Ground Plane
  const groundColor =
    mapId === 'coastal-highway'
      ? 0x6e6656
      : mapId === 'alpine-pass'
        ? 0x253124
        : 0x242a26;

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
    color: 0x6e7278,
    roughness: 0.85,
    metalness: 0.05
  });
  const jerseyCapMat = new THREE.MeshStandardMaterial({
    color: 0x575b61,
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

  // 3. Smooth CatmullRomCurve3 Spline Track with Multi-Channel Asphalt
  const curvePts = waypoints.map((wp) => new THREE.Vector3(wp.x, 0, wp.y));
  const curve = new THREE.CatmullRomCurve3(curvePts, true, 'centripetal', 0.5);
  const splineSegments = 220;

  const gravelGeo = buildSplineRibbon(
    curve,
    splineSegments,
    roadWidth + 58,
    0.015,
    120
  );
  const gravelMat = new THREE.MeshStandardMaterial({
    color: mapId === 'coastal-highway' ? 0x6b6150 : 0x453f37,
    roughness: 0.96,
    metalness: 0.02
  });
  const gravelMesh = new THREE.Mesh(gravelGeo, gravelMat);
  gravelMesh.receiveShadow = true;
  group.add(gravelMesh);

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
    bumpMap: asphaltBump,
    bumpScale: 0.35,
    roughnessMap: asphaltRough,
    roughness: 0.68,
    metalness: 0.14,
    envMapIntensity: 0.85
  });
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Instanced Center Dashed Lane Markings
  const dashCount = 96;
  const dashInst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(18, 3.2),
    new THREE.MeshStandardMaterial({ color: 0xa6abb2, roughness: 0.82 }),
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
      color: 0x5c636d,
      metalness: 0.78,
      roughness: 0.32
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0x1e2228,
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
    color: 0x353940,
    roughness: 0.48,
    metalness: 0.45
  });
  const chevronMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.7,
    roughness: 0.35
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

  // 6. GPU-Instanced Dense Realistic Roadside Forest (trunks + multi-tier canopies)
  const forestCoords: Array<{ x: number; z: number; scale: number }> = [];
  let treeSeed = 9001;
  const tRand = () => {
    treeSeed = (treeSeed * 16807) % 2147483647;
    return (treeSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 160 && forestCoords.length < 56; i++) {
    const tx = 65 + tRand() * (worldWidth - 130);
    const tz = 65 + tRand() * (worldHeight - 130);
    if (!isNearRoad(tx, tz, waypoints, roadWidth * 0.88)) {
      forestCoords.push({ x: tx, z: tz, scale: 0.75 + tRand() * 0.55 });
    }
  }

  if (forestCoords.length > 0) {
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(2.6, 4.0, 24, 7),
      new THREE.MeshStandardMaterial({ color: 0x3b2e22, roughness: 0.92 }),
      forestCoords.length
    );
    const lowerCanopyInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(17, 30, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e3521, roughness: 0.88 }),
      forestCoords.length
    );
    const upperCanopyInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(12, 24, 8),
      new THREE.MeshStandardMaterial({ color: 0x264229, roughness: 0.86 }),
      forestCoords.length
    );

    forestCoords.forEach((t, idx) => {
      dummy.position.set(t.x, 12 * t.scale, t.z);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(t.x, 28 * t.scale, t.z);
      dummy.updateMatrix();
      lowerCanopyInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(t.x, 42 * t.scale, t.z);
      dummy.updateMatrix();
      upperCanopyInst.setMatrixAt(idx, dummy.matrix);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    lowerCanopyInst.instanceMatrix.needsUpdate = true;
    upperCanopyInst.instanceMatrix.needsUpdate = true;
    group.add(trunkInst, lowerCanopyInst, upperCanopyInst);
  }

  // 7. Map-Specific Environments
  if (mapId === 'coastal-highway') {
    const waterGeo = new THREE.PlaneGeometry(4600, 1900);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f2d44,
      metalness: 0.92,
      roughness: 0.06,
      clearcoat: 0.9,
      envMapIntensity: 1.5
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(worldWidth / 2, 0.25, -960);
    group.add(water);

    const cliffCount = 12;
    const cliffInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0x4b453d, roughness: 0.92 }),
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
  } else if (mapId === 'alpine-pass') {
    const peakCount = 20;
    const peakInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 6),
      new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.9 }),
      peakCount
    );
    const snowInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.45, 0.35, 6),
      new THREE.MeshStandardMaterial({ color: 0x9fb0c2, roughness: 0.78 }),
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
  } else {
    const buildingCount = 18;
    const glassInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshPhysicalMaterial({
        color: 0x2c3846,
        metalness: 0.88,
        roughness: 0.12,
        clearcoat: 0.8,
        envMapIntensity: 1.4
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
