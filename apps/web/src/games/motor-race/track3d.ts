import * as THREE from 'three';
import type { MapId, TrackConfig, Vec2 } from '@gamehub/shared';
import { HIGHWAY_OBSTACLES } from './types';

export interface Track3DHandle {
  group: THREE.Group;
  boostPadRings: THREE.Mesh[];
  update: (timeSec: number) => void;
  dispose: () => void;
}

interface SplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  u: number;
}

let cachedAsphaltMap: THREE.CanvasTexture | null = null;
let cachedAsphaltBump: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;
let cachedGrassMap: THREE.CanvasTexture | null = null;

function getAsphaltTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedAsphaltMap && cachedAsphaltBump && cachedAsphaltRoughness) {
    return {
      map: cachedAsphaltMap,
      bumpMap: cachedAsphaltBump,
      roughnessMap: cachedAsphaltRoughness
    };
  }

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 256;
  colorCanvas.height = 256;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rCtx = roughCanvas.getContext('2d');

  if (cCtx && bCtx && rCtx) {
    cCtx.fillStyle = '#24272d';
    cCtx.fillRect(0, 0, 256, 256);

    bCtx.fillStyle = 'rgb(128, 128, 128)';
    bCtx.fillRect(0, 0, 256, 256);

    rCtx.fillStyle = 'rgb(165, 165, 165)';
    rCtx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 3600; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 30 + Math.floor(Math.random() * 24);
      cCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      cCtx.fillRect(x, y, 2, 2);

      const bv = 90 + Math.floor(Math.random() * 90);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 2, 2);

      const rv = 115 + Math.floor(Math.random() * 105);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }

    // Tire-wear racing grooves (smoother specular sheen under moonlight & headlights)
    cCtx.fillStyle = 'rgba(18, 20, 25, 0.34)';
    cCtx.fillRect(0, 52, 256, 38);
    cCtx.fillRect(0, 166, 256, 38);
    rCtx.fillStyle = 'rgba(72, 72, 72, 0.55)';
    rCtx.fillRect(0, 52, 256, 38);
    rCtx.fillRect(0, 166, 256, 38);

    // Highway edge lines
    cCtx.fillStyle = 'rgba(220, 224, 230, 0.65)';
    cCtx.fillRect(0, 8, 256, 4);
    cCtx.fillRect(0, 244, 256, 4);

    // Dashed center line
    cCtx.fillStyle = 'rgba(224, 174, 82, 0.78)';
    cCtx.fillRect(16, 125, 92, 5);
    cCtx.fillRect(148, 125, 92, 5);
  }

  cachedAsphaltMap = new THREE.CanvasTexture(colorCanvas);
  cachedAsphaltMap.wrapS = THREE.RepeatWrapping;
  cachedAsphaltMap.wrapT = THREE.RepeatWrapping;
  cachedAsphaltMap.anisotropy = 4;

  cachedAsphaltBump = new THREE.CanvasTexture(bumpCanvas);
  cachedAsphaltBump.wrapS = THREE.RepeatWrapping;
  cachedAsphaltBump.wrapT = THREE.RepeatWrapping;
  cachedAsphaltBump.anisotropy = 4;

  cachedAsphaltRoughness = new THREE.CanvasTexture(roughCanvas);
  cachedAsphaltRoughness.wrapS = THREE.RepeatWrapping;
  cachedAsphaltRoughness.wrapT = THREE.RepeatWrapping;
  cachedAsphaltRoughness.anisotropy = 4;

  return {
    map: cachedAsphaltMap,
    bumpMap: cachedAsphaltBump,
    roughnessMap: cachedAsphaltRoughness
  };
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
  cachedGrassMap.repeat.set(60, 60);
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

function sampleClosedSpline(waypoints: Vec2[], segments = 220): SplineSample[] {
  const pts3 = waypoints.map((wp) => new THREE.Vector3(wp.x, 0, wp.y));
  const curve = new THREE.CatmullRomCurve3(pts3, true, 'catmullrom', 0.25);
  const samples: SplineSample[] = [];
  let accumU = 0;
  let prev = curve.getPointAt(0);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t % 1);
    const tan = curve.getTangentAt(t % 1).normalize();
    if (i > 0) {
      accumU += p.distanceTo(prev);
      prev = p;
    }
    samples.push({
      x: p.x,
      z: p.z,
      tx: tan.x,
      tz: tan.z,
      nx: -tan.z,
      nz: tan.x,
      u: accumU * 0.018
    });
  }
  return samples;
}

function buildSplineRibbonGeometry(
  samples: SplineSample[],
  width: number,
  yHeight: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = width / 2;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    positions.push(
      s.x + s.nx * halfW, yHeight, s.z + s.nz * halfW,
      s.x - s.nx * halfW, yHeight, s.z - s.nz * halfW
    );
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(s.u, 0, s.u, 1);

    if (i < samples.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

function buildSplineWallGeometry(
  samples: SplineSample[],
  offset: number,
  height: number,
  yBase: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const wx = s.x + s.nx * offset;
    const wz = s.z + s.nz * offset;
    positions.push(wx, yBase, wz, wx, yBase + height, wz);
    uvs.push(s.u, 0, s.u, 1);

    if (i < samples.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function buildMotorTrack3D(
  track: TrackConfig,
  mapId: MapId = 'alpine-pass'
): Track3DHandle {
  const group = new THREE.Group();
  const boostPadRings: THREE.Mesh[] = [];
  const textures: THREE.Texture[] = [];

  // Ground terrain
  const grassMap = getGrassTexture();
  const groundColor =
    mapId === 'city-circuit'
      ? 0x3b3d42
      : mapId === 'coastal-highway'
        ? 0x6b634e
        : 0xffffff;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshStandardMaterial({
      color: groundColor,
      map: mapId === 'city-circuit' ? null : grassMap,
      roughness: 0.95,
      metalness: 0.0
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(track.worldWidth / 2, -0.05, track.worldHeight / 2);
  ground.receiveShadow = true;
  group.add(ground);

  // Smooth CatmullRom spline samples
  const samples = sampleClosedSpline(track.waypoints, 220);

  // Gravel / concrete shoulder ribbon
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: mapId === 'city-circuit' ? 0x4b4e54 : 0x5c5449,
    roughness: 0.94,
    metalness: 0.04
  });
  const shoulderMesh = new THREE.Mesh(
    buildSplineRibbonGeometry(samples, track.roadWidth + 32, 0.02),
    shoulderMat
  );
  shoulderMesh.receiveShadow = true;
  group.add(shoulderMesh);

  // Smooth weathered tarmac ribbon with multi-channel map, bumpMap & roughnessMap
  const { map: asphaltMap, bumpMap: asphaltBump, roughnessMap: asphaltRough } =
    getAsphaltTextures();
  const roadMesh = new THREE.Mesh(
    buildSplineRibbonGeometry(samples, track.roadWidth, 0.05),
    new THREE.MeshStandardMaterial({
      map: asphaltMap,
      bumpMap: asphaltBump,
      bumpScale: 0.35,
      roughnessMap: asphaltRough,
      roughness: 0.72,
      metalness: 0.16,
      envMapIntensity: 1.25
    })
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Smooth galvanized steel guardrails along both sides of the spline
  const railOffset = track.roadWidth / 2 + 16;
  const railMat = new THREE.MeshStandardMaterial({
    color: mapId === 'city-circuit' ? 0x717680 : 0x8b929a,
    metalness: 0.72,
    roughness: 0.35,
    side: THREE.DoubleSide
  });
  for (const side of [-1, 1]) {
    const railMesh = new THREE.Mesh(
      buildSplineWallGeometry(samples, railOffset * side, 2.2, 2.0),
      railMat
    );
    railMesh.castShadow = true;
    group.add(railMesh);
  }

  // Instanced guardrail posts & streetlights along the spline
  const dummy = new THREE.Object3D();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x5c626a,
    metalness: 0.65,
    roughness: 0.45
  });
  const postStep = 4;
  const postCount = Math.floor((samples.length - 1) / postStep) * 2;
  const postInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.6, 5, 1.6),
    postMat,
    postCount
  );
  let pIdx = 0;
  for (let i = 0; i < samples.length - 1; i += postStep) {
    const s = samples[i];
    const ry = -Math.atan2(s.tz, s.tx);
    for (const side of [-1, 1]) {
      if (pIdx >= postCount) break;
      dummy.position.set(s.x + s.nx * railOffset * side, 2.5, s.z + s.nz * railOffset * side);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  group.add(postInst);

  // Sparse streetlights along outer spline
  const lightStep = 14;
  const lightCount = Math.floor((samples.length - 1) / lightStep);
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b5,
    emissive: 0xffd296,
    emissiveIntensity: 0.45,
    roughness: 0.3
  });
  const polesInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.8, 1.1, 34, 8),
    postMat,
    lightCount
  );
  const armsInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(10, 0.9, 0.9),
    postMat,
    lightCount
  );
  const lampsInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(4.5, 1.0, 2.6),
    lampMat,
    lightCount
  );
  for (let l = 0; l < lightCount; l++) {
    const s = samples[l * lightStep];
    const ry = -Math.atan2(s.tz, s.tx);
    const px = s.x + s.nx * (railOffset + 8);
    const pz = s.z + s.nz * (railOffset + 8);

    dummy.position.set(px, 17, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(l, dummy.matrix);

    dummy.position.set(px - s.nx * 4, 34, pz - s.nz * 4);
    dummy.rotation.set(0, ry, 0);
    dummy.updateMatrix();
    armsInst.setMatrixAt(l, dummy.matrix);

    dummy.position.set(px - s.nx * 8, 33.4, pz - s.nz * 8);
    dummy.rotation.set(0, ry, 0);
    dummy.updateMatrix();
    lampsInst.setMatrixAt(l, dummy.matrix);
  }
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
    lineMesh.receiveShadow = true;
    group.add(lineMesh);

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x6c737d,
      metalness: 0.78,
      roughness: 0.35
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0x22252a,
      roughness: 0.55,
      metalness: 0.25
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      roughness: 0.45
    });

    const halfSpan = track.roadWidth / 2 + 14;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(5, 46, 5), steelMat);
      pillar.position.set(startCp.x, 23, startCp.y + side * halfSpan);
      pillar.castShadow = true;
      group.add(pillar);
    }

    const crossbar = new THREE.Mesh(
      new THREE.BoxGeometry(7, 9, halfSpan * 2 + 8),
      bannerMat
    );
    crossbar.position.set(startCp.x, 45, startCp.y);
    crossbar.castShadow = true;
    group.add(crossbar);

    const accentStripe = new THREE.Mesh(
      new THREE.BoxGeometry(7.4, 2.2, halfSpan * 2 + 4),
      accentMat
    );
    accentStripe.position.set(startCp.x, 41.5, startCp.y);
    group.add(accentStripe);
  }

  // Nitro boost pads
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
  coneBodies.castShadow = true;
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

  // Map-specific environment props
  const centerX = track.worldWidth / 2;
  const centerZ = track.worldHeight / 2;

  if (mapId === 'coastal-highway') {
    // Reflective ocean water plane on the east/south coast
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(5200, 5200),
      new THREE.MeshStandardMaterial({
        color: 0x1e5c78,
        metalness: 0.82,
        roughness: 0.14,
        envMapIntensity: 1.4
      })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(track.worldWidth + 1650, -0.4, track.worldHeight / 2);
    group.add(ocean);

    // Coastal cliffs & palm trees
    const cliffInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0x7a6b58, roughness: 0.92 }),
      18
    );
    for (let i = 0; i < 18; i++) {
      const theta = (i / 18) * Math.PI * 1.4 + Math.PI * 0.7;
      const dist = 1450 + (i % 3) * 180;
      dummy.position.set(
        centerX + Math.cos(theta) * dist,
        35 + (i % 3) * 20,
        centerZ + Math.sin(theta) * dist
      );
      dummy.rotation.set(0, theta, 0);
      dummy.scale.set(95, 65 + (i % 4) * 22, 85);
      dummy.updateMatrix();
      cliffInst.setMatrixAt(i, dummy.matrix);
    }
    group.add(cliffInst);

    const palmCount = 24;
    const palmTrunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1.6, 2.6, 36, 7),
      new THREE.MeshStandardMaterial({ color: 0x5c4734, roughness: 0.9 }),
      palmCount
    );
    const palmCrowns = new THREE.InstancedMesh(
      new THREE.ConeGeometry(16, 12, 7),
      new THREE.MeshStandardMaterial({ color: 0x3b6334, roughness: 0.82 }),
      palmCount
    );
    for (let i = 0; i < palmCount; i++) {
      const theta = (i / palmCount) * Math.PI * 2;
      const dist = 1220 + (i % 4) * 120;
      const px = centerX + Math.cos(theta) * dist;
      const pz = centerZ + Math.sin(theta) * dist;
      dummy.position.set(px, 18, pz);
      dummy.rotation.set(0.08, theta, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      palmTrunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 37, pz);
      dummy.updateMatrix();
      palmCrowns.setMatrixAt(i, dummy.matrix);
    }
    group.add(palmTrunks, palmCrowns);
  } else if (mapId === 'alpine-pass') {
    // Layered mountain ridges & pine forest
    const peakCount = 24;
    const peaks = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 5),
      new THREE.MeshStandardMaterial({ color: 0x545b63, roughness: 0.9 }),
      peakCount
    );
    for (let i = 0; i < peakCount; i++) {
      const theta = (i / peakCount) * Math.PI * 2;
      const dist = 1550 + (i % 3) * 260;
      const h = 240 + ((i * 73) % 240);
      const r = 180 + ((i * 41) % 120);
      dummy.position.set(
        centerX + Math.cos(theta) * dist,
        h / 2 - 10,
        centerZ + Math.sin(theta) * dist
      );
      dummy.rotation.set(0, theta, 0);
      dummy.scale.set(r, h, r);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    group.add(peaks);

    const treeCount = 36;
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(2.2, 3.2, 22, 6),
      new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.95 }),
      treeCount
    );
    const pines = new THREE.InstancedMesh(
      new THREE.ConeGeometry(16, 48, 7),
      new THREE.MeshStandardMaterial({ color: 0x2a3b28, roughness: 0.88 }),
      treeCount
    );
    for (let i = 0; i < treeCount; i++) {
      const theta = (i / treeCount) * Math.PI * 2 + 0.08;
      const dist = 1220 + (i % 4) * 140;
      const tx = centerX + Math.cos(theta) * dist;
      const tz = centerZ + Math.sin(theta) * dist;
      const s = 0.85 + (i % 3) * 0.25;
      dummy.position.set(tx, 11 * s, tz);
      dummy.rotation.set(0, theta, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, 35 * s, tz);
      dummy.updateMatrix();
      pines.setMatrixAt(i, dummy.matrix);
    }
    group.add(trunks, pines);
  } else {
    // City Circuit: reflective glass skyscrapers & stadium floodlights
    const towerCount = 28;
    const glassSkyscrapers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        metalness: 0.85,
        roughness: 0.14,
        envMapIntensity: 1.4
      }),
      towerCount
    );
    for (let i = 0; i < towerCount; i++) {
      const theta = (i / towerCount) * Math.PI * 2;
      const dist = 1420 + (i % 3) * 190;
      const h = 180 + ((i * 79) % 280);
      const w = 85 + ((i * 37) % 65);
      dummy.position.set(
        centerX + Math.cos(theta) * dist,
        h / 2,
        centerZ + Math.sin(theta) * dist
      );
      dummy.rotation.set(0, theta, 0);
      dummy.scale.set(w, h, w);
      dummy.updateMatrix();
      glassSkyscrapers.setMatrixAt(i, dummy.matrix);
    }
    group.add(glassSkyscrapers);
  }

  // GPU-Instanced dense realistic roadside forest (multi-tier canopies outside road corridor)
  const forestCount = 84;
  const fTrunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1.8, 2.8, 20, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b2e22, roughness: 0.95 }),
    forestCount
  );
  const fCanopyLow = new THREE.InstancedMesh(
    new THREE.ConeGeometry(13, 28, 7),
    new THREE.MeshStandardMaterial({ color: 0x1e2e20, roughness: 0.9 }),
    forestCount
  );
  const fCanopyHigh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(9.5, 22, 7),
    new THREE.MeshStandardMaterial({ color: 0x263b28, roughness: 0.88 }),
    forestCount
  );
  let placed = 0;
  for (let i = 0; i < samples.length - 1 && placed < forestCount; i += 3) {
    const s = samples[i];
    const side = placed % 2 === 0 ? 1 : -1;
    const offset = track.roadWidth / 2 + 48 + ((placed * 17) % 70);
    const tx = s.x + s.nx * offset * side;
    const tz = s.z + s.nz * offset * side;

    // Ensure tree is not inside another road segment
    let tooClose = false;
    for (let j = 0; j < samples.length - 1; j += 6) {
      const o = samples[j];
      const dx = tx - o.x;
      const dz = tz - o.z;
      if (dx * dx + dz * dz < (track.roadWidth / 2 + 28) * (track.roadWidth / 2 + 28)) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const scale = 0.85 + (placed % 4) * 0.18;
    dummy.position.set(tx, 10 * scale, tz);
    dummy.rotation.set(0, (placed * 1.1) % Math.PI, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    fTrunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(tx, 26 * scale, tz);
    dummy.updateMatrix();
    fCanopyLow.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(tx, 39 * scale, tz);
    dummy.updateMatrix();
    fCanopyHigh.setMatrixAt(placed, dummy.matrix);

    placed += 1;
  }
  fTrunks.count = placed;
  fCanopyLow.count = placed;
  fCanopyHigh.count = placed;
  group.add(fTrunks, fCanopyLow, fCanopyHigh);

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
