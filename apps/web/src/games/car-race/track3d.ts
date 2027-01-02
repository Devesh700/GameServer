import * as THREE from 'three';
import type { TrackConfig, Vec2 } from '@gamehub/shared';
import type { WeatherMode } from './types';
import { loadBuildingGltf } from './assetLoader';

export type CarRaceMapId = 'coastal-highway' | 'alpine-pass' | 'city-circuit' | 'metro-open-world';

export interface MapAtmosphere {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  lampIntensity: number;
}

export interface BoostPadVisual {
  group: THREE.Group;
  chevron: THREE.Mesh;
}

export type TrafficSignalState = 'green' | 'amber' | 'red';

export interface TrafficLightNode {
  x: number;
  z: number;
  angle: number;
  cycleOffset: number;
  state: TrafficSignalState;
  redMat: THREE.MeshStandardMaterial;
  amberMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
}

export interface Track3DAssets {
  group: THREE.Group;
  boostPads: BoostPadVisual[];
  atmosphere: MapAtmosphere;
  asphaltMat: THREE.MeshPhysicalMaterial;
  waterMat: THREE.MeshPhysicalMaterial | null;
  streetLampMat: THREE.MeshStandardMaterial;
  trafficLights: TrafficLightNode[];
  updateTrafficLights: (elapsedSec: number) => void;
  updateEnvironment: (elapsedSec: number) => void;
  dispose: () => void;
}

let cachedAsphaltAlbedo: THREE.CanvasTexture | null = null;
let cachedAsphaltBump: THREE.CanvasTexture | null = null;
let cachedAsphaltNormal: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;
let cachedGrassAlbedo: THREE.CanvasTexture | null = null;
let cachedFoliageAlpha: THREE.CanvasTexture | null = null;
let cachedBuildingWindows: THREE.CanvasTexture | null = null;

export function getMapAtmosphere(
  mapId: CarRaceMapId,
  weather: WeatherMode = 'night'
): MapAtmosphere {
  if (weather === 'day') {
    return {
      skyTop: new THREE.Color(0x2d6cb5),
      skyHorizon: new THREE.Color(0xa6c8e8),
      fogColor: 0x9ec0de,
      fogNear: 900,
      fogFar: 3200,
      sunColor: 0xfff3dc,
      sunIntensity: 2.35,
      hemiSky: 0x9fd0ff,
      hemiGround: mapId === 'alpine-pass' ? 0x3b4438 : 0x363a35,
      lampIntensity: 0.1
    };
  }
  if (weather === 'dusk') {
    return {
      skyTop: new THREE.Color(0x1f2544),
      skyHorizon: new THREE.Color(0xc96a4b),
      fogColor: 0x875049,
      fogNear: 750,
      fogFar: 2700,
      sunColor: 0xffa463,
      sunIntensity: 1.75,
      hemiSky: 0xa46b72,
      hemiGround: 0x262124,
      lampIntensity: 1.4
    };
  }
  if (weather === 'rain') {
    return {
      skyTop: new THREE.Color(0x16202c),
      skyHorizon: new THREE.Color(0x3a4859),
      fogColor: 0x2d3a4b,
      fogNear: 760,
      fogFar: 2650,
      sunColor: 0xa5b4c8,
      sunIntensity: 1.25,
      hemiSky: 0x7b8fa8,
      hemiGround: 0x2a323d,
      lampIntensity: 2.4
    };
  }

  // Moonlit twilight/night atmosphere so headlights, taillights & clearcoat shine
  switch (mapId) {
    case 'coastal-highway':
      return {
        skyTop: new THREE.Color(0x060c1a),
        skyHorizon: new THREE.Color(0x162642),
        fogColor: 0x132238,
        fogNear: 680,
        fogFar: 2500,
        sunColor: 0xb8d0f0,
        sunIntensity: 1.25,
        hemiSky: 0x4b6a96,
        hemiGround: 0x1b222c,
        lampIntensity: 2.6
      };
    case 'alpine-pass':
      return {
        skyTop: new THREE.Color(0x070e1c),
        skyHorizon: new THREE.Color(0x1b2c44),
        fogColor: 0x17263a,
        fogNear: 680,
        fogFar: 2500,
        sunColor: 0xc2d8f5,
        sunIntensity: 1.2,
        hemiSky: 0x526f99,
        hemiGround: 0x1a241f,
        lampIntensity: 2.4
      };
    case 'city-circuit':
    default:
      return {
        skyTop: new THREE.Color(0x080d18),
        skyHorizon: new THREE.Color(0x1a2538),
        fogColor: 0x152030,
        fogNear: 680,
        fogFar: 2500,
        sunColor: 0xc4d4eb,
        sunIntensity: 1.2,
        hemiSky: 0x4d6487,
        hemiGround: 0x1c1f24,
        lampIntensity: 2.8
      };
  }
}

function getAsphaltTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedAsphaltAlbedo && cachedAsphaltBump && cachedAsphaltNormal && cachedAsphaltRoughness) {
    return {
      map: cachedAsphaltAlbedo,
      bumpMap: cachedAsphaltBump,
      normalMap: cachedAsphaltNormal,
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

  // Tangent-space normal map derived from bump heights
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = 256;
  normalCanvas.height = 256;
  const nCtx = normalCanvas.getContext('2d');
  if (nCtx && bCtx) {
    const bData = bCtx.getImageData(0, 0, 256, 256).data;
    const nImg = nCtx.createImageData(256, 256);
    const strength = 2.2;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const xm = (x + 255) & 255;
        const xp = (x + 1) & 255;
        const ym = (y + 255) & 255;
        const yp = (y + 1) & 255;
        const hL = bData[(y * 256 + xm) * 4] / 255;
        const hR = bData[(y * 256 + xp) * 4] / 255;
        const hU = bData[(ym * 256 + x) * 4] / 255;
        const hD = bData[(yp * 256 + x) * 4] / 255;
        let nx = (hL - hR) * strength;
        let ny = (hU - hD) * strength;
        let nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;
        const idx = (y * 256 + x) * 4;
        nImg.data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
        nImg.data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
        nImg.data[idx + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
        nImg.data[idx + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
  }
  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;

  cachedAsphaltAlbedo = map;
  cachedAsphaltBump = bumpMap;
  cachedAsphaltNormal = normalMap;
  cachedAsphaltRoughness = roughnessMap;
  return { map, bumpMap, normalMap, roughnessMap };
}

function getFoliageAlphaMap(): THREE.CanvasTexture {
  if (cachedFoliageAlpha) return cachedFoliageAlpha;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    let seed = 7717;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 42; i++) {
      const cx = 16 + rand() * (size - 32);
      const cy = 12 + rand() * (size - 24);
      const r = 10 + rand() * 16;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  cachedFoliageAlpha = tex;
  return tex;
}

function getBuildingWindowTexture(): THREE.CanvasTexture {
  if (cachedBuildingWindows) return cachedBuildingWindows;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#11161f';
    ctx.fillRect(0, 0, size, size);
    let seed = 5501;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let row = 4; row < size - 8; row += 14) {
      for (let col = 6; col < size - 10; col += 16) {
        const lit = rand();
        if (lit > 0.36) {
          ctx.fillStyle = lit > 0.78 ? '#fde68a' : lit > 0.56 ? '#93c5fd' : '#cbd5e1';
          ctx.fillRect(col, row, 9, 8);
        } else {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(col, row, 9, 8);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedBuildingWindows = tex;
  return tex;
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
  mapId: CarRaceMapId = 'city-circuit',
  weather: WeatherMode = 'night'
): Track3DAssets {
  const group = new THREE.Group();
  const { worldWidth, worldHeight, roadWidth, waypoints, checkpoints, boostPads } =
    track;
  const atmosphere = getMapAtmosphere(mapId, weather);
  const {
    map: asphaltMap,
    bumpMap: asphaltBump,
    normalMap: asphaltNormal,
    roughnessMap: asphaltRough
  } = getAsphaltTextures();
  const grassMap = getGrassTexture();
  const foliageAlpha = getFoliageAlphaMap();
  const isOpenWorld = mapId === 'metro-open-world' || worldWidth >= 4000;
  const rainUniforms = { uTime: { value: 0 } };

  // 1. Base Ground Plane
  const isCityMap = mapId === 'city-circuit' || mapId === 'metro-open-world';
  const groundColor =
    mapId === 'coastal-highway'
      ? 0x6e6656
      : mapId === 'alpine-pass'
        ? 0x253124
        : 0x2e3540;

  const groundGeo = new THREE.PlaneGeometry(worldWidth + 2800, worldHeight + 2800);
  const groundMat = new THREE.MeshStandardMaterial({
    color: groundColor,
    map: mapId === 'coastal-highway' || isCityMap ? null : grassMap,
    roughness: isCityMap ? 0.88 : 0.94,
    metalness: isCityMap ? 0.08 : 0.02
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
  const splineSegments = isOpenWorld ? 360 : 220;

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
  const isRain = weather === 'rain';
  const asphaltMat = new THREE.MeshPhysicalMaterial({
    color: isRain ? 0xd4dce6 : 0xffffff,
    map: asphaltMap,
    bumpMap: asphaltBump,
    bumpScale: 0.3,
    normalMap: asphaltNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: asphaltRough,
    roughness: isRain ? 0.18 : 0.68,
    metalness: isRain ? 0.32 : 0.14,
    clearcoat: isRain ? 0.96 : 0.08,
    clearcoatRoughness: isRain ? 0.08 : 0.6,
    envMapIntensity: isRain ? 1.75 : 0.85
  });
  if (isRain) {
    asphaltMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = rainUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vWorldPosRain;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>\nvWorldPosRain = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uTime;\nvarying vec3 vWorldPosRain;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          vec2 rCell = floor(vWorldPosRain.xz * 0.28);
          vec2 rFrac = fract(vWorldPosRain.xz * 0.28) - 0.5;
          float rHash = fract(sin(dot(rCell, vec2(127.1, 311.7))) * 43758.5453);
          float rWave = fract(uTime * 1.85 + rHash);
          float rDist = length(rFrac);
          float rRing = smoothstep(0.06, 0.0, abs(rDist - rWave * 0.45)) * (1.0 - rWave);
          float puddleMask = smoothstep(0.35, 0.72, sin(vWorldPosRain.x * 0.035) * cos(vWorldPosRain.z * 0.035) * 0.5 + 0.5);
          roughnessFactor = mix(roughnessFactor, 0.06, puddleMask * 0.7 + rRing * 0.45);`
        );
    };
  }
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Instanced Center Dashed Lane Markings
  const dashCount = isOpenWorld ? 180 : 96;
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
  for (let i = 0; i < (isOpenWorld ? 420 : 160) && forestCoords.length < (isOpenWorld ? 140 : 56); i++) {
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
      new THREE.MeshStandardMaterial({
        color: 0x1e3521,
        roughness: 0.88,
        alphaMap: foliageAlpha,
        alphaTest: 0.35,
        side: THREE.DoubleSide
      }),
      forestCoords.length
    );
    const upperCanopyInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(12, 24, 8),
      new THREE.MeshStandardMaterial({
        color: 0x264229,
        roughness: 0.86,
        alphaMap: foliageAlpha,
        alphaTest: 0.35,
        side: THREE.DoubleSide
      }),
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

  // 7. Roadside Guardrails, Signs, LOD Streetlights & Map-Specific Environments
  const streetLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd27d,
    emissiveIntensity: atmosphere.lampIntensity,
    roughness: 0.2
  });

  // Instanced roadside guardrail posts along spline
  const railCount = isOpenWorld ? 120 : 72;
  const railPostInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.2, 7.5, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.35 }),
    railCount
  );
  const railBeamInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(22, 2.0, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.3 }),
    railCount
  );
  for (let i = 0; i < railCount; i++) {
    const t = i / railCount;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const angle = Math.atan2(tan.z, tan.x);
    const normalX = -tan.z;
    const normalZ = tan.x;
    const offset = roadWidth * 0.5 + 18;
    const rx = pt.x + normalX * offset;
    const rz = pt.z + normalZ * offset;

    dummy.position.set(rx, 3.7, rz);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    railPostInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(rx, 5.4, rz);
    dummy.updateMatrix();
    railBeamInst.setMatrixAt(i, dummy.matrix);
  }
  railPostInst.instanceMatrix.needsUpdate = true;
  railBeamInst.instanceMatrix.needsUpdate = true;
  group.add(railPostInst, railBeamInst);

  // LOD Streetlights (18 around the circuit)
  const poleGeo = new THREE.CylinderGeometry(1.0, 1.4, 34, 6);
  const armGeo = new THREE.BoxGeometry(10, 1.1, 1.2);
  const lampHeadGeo = new THREE.BoxGeometry(4.5, 1.0, 2.2);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.75,
    roughness: 0.35
  });
  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const angle = Math.atan2(tan.z, tan.x);
    const side = i % 2 === 0 ? 1 : -1;
    const offset = (roadWidth * 0.5 + 16) * side;

    const lod = new THREE.LOD();
    lod.position.set(pt.x - tan.z * offset, 0, pt.z + tan.x * offset);
    lod.rotation.y = -angle + (side > 0 ? Math.PI / 2 : -Math.PI / 2);

    const hi = new THREE.Group();
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 17;
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(4.5, 33.5, 0);
    const bulb = new THREE.Mesh(lampHeadGeo, streetLampMat);
    bulb.position.set(8.5, 32.8, 0);
    hi.add(pole, arm, bulb);

    const lo = new THREE.Mesh(poleGeo, poleMat);
    lo.position.y = 17;

    lod.addLevel(hi, 0);
    lod.addLevel(lo, 480);
    group.add(lod);
  }

  // Instanced Roadside Signs (Speed Limit & Curve Chevrons)
  const signCount = 12;
  const signPostInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.7, 0.7, 18, 6),
    poleMat,
    signCount
  );
  const signFaceInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.0, 7.5, 7.5),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.35,
      roughness: 0.4
    }),
    signCount
  );
  for (let i = 0; i < signCount; i++) {
    const t = (i + 0.35) / signCount;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const angle = Math.atan2(tan.z, tan.x);
    const offset = roadWidth * 0.5 + 24;
    const sx = pt.x - tan.z * offset;
    const sz = pt.z + tan.x * offset;
    dummy.position.set(sx, 9, sz);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    signPostInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx, 16, sz);
    dummy.updateMatrix();
    signFaceInst.setMatrixAt(i, dummy.matrix);
  }
  signPostInst.instanceMatrix.needsUpdate = true;
  signFaceInst.instanceMatrix.needsUpdate = true;
  group.add(signPostInst, signFaceInst);

  let waterMat: THREE.MeshPhysicalMaterial | null = null;
  const trafficLights: TrafficLightNode[] = [];

  if (mapId === 'coastal-highway') {
    const waterGeo = new THREE.PlaneGeometry(4600, 1900);
    waterMat = new THREE.MeshPhysicalMaterial({
      color: weather === 'day' ? 0x0e5a8a : 0x0f2d44,
      metalness: 0.92,
      roughness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 1.65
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
    // Sheer cliff edge rocks & mountain peaks
    const peakCount = 22;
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
      const dist = 1120 + (i % 3) * 210;
      const px = worldWidth / 2 + Math.cos(a) * dist;
      const pz = worldHeight / 2 + Math.sin(a) * dist;
      const h = 390 + (i % 4) * 120;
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
    // City Circuit & Los Metro Open World: Procedural Skyline + Signalized Intersections
    const windowTex = getBuildingWindowTexture();
    const isMetroOpen = mapId === 'metro-open-world';
    const buildingMat = new THREE.MeshPhysicalMaterial({
      color: 0x2c3846,
      map: windowTex,
      emissiveMap: windowTex,
      emissive: new THREE.Color(0xdbeafe),
      emissiveIntensity: weather === 'day' ? 0.15 : 0.85,
      metalness: 0.78,
      roughness: 0.18,
      clearcoat: 0.75,
      envMapIntensity: 1.4
    });

    if (isMetroOpen) {
      // Coastal Ocean Strip along eastern shoreline
      waterMat = new THREE.MeshPhysicalMaterial({
        color: 0x0c344f,
        roughness: 0.12,
        metalness: 0.25,
        clearcoat: 0.95,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.6
      });
      const oceanMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(3200, worldHeight + 4800),
        waterMat
      );
      oceanMesh.rotation.x = -Math.PI / 2;
      oceanMesh.position.set(worldWidth + 1650, -0.5, worldHeight / 2);
      group.add(oceanMesh);

      // Procedural city grid blocks placed outside road corridors
      const blockCoords: Array<{ x: number; z: number; w: number; d: number; h: number }> = [];
      let bSeed = 31337;
      const bRand = () => {
        bSeed = (bSeed * 16807) % 2147483647;
        return (bSeed - 1) / 2147483646;
      };
      for (let gx = 320; gx < worldWidth - 320; gx += 340) {
        for (let gz = 320; gz < worldHeight - 320; gz += 340) {
          if (blockCoords.length >= 120) break;
          if (!isNearRoad(gx, gz, waypoints, roadWidth * 1.15)) {
            const distCenter = Math.hypot(gx - worldWidth * 0.5, gz - worldHeight * 0.5);
            const isDowntown = distCenter < 1300;
            blockCoords.push({
              x: gx + (bRand() - 0.5) * 40,
              z: gz + (bRand() - 0.5) * 40,
              w: isDowntown ? 110 + bRand() * 65 : 85 + bRand() * 55,
              d: isDowntown ? 110 + bRand() * 65 : 85 + bRand() * 55,
              h: isDowntown ? 260 + bRand() * 290 : 85 + bRand() * 145
            });
          }
        }
      }
      if (blockCoords.length > 0) {
        const metroInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(1, 1, 1),
          buildingMat,
          blockCoords.length
        );
        blockCoords.forEach((b, idx) => {
          dummy.position.set(b.x, b.h / 2, b.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(b.w, b.h, b.d);
          dummy.updateMatrix();
          metroInst.setMatrixAt(idx, dummy.matrix);
        });
        metroInst.instanceMatrix.needsUpdate = true;
        group.add(metroInst);
      }

      // LOD Landmark Towers in Downtown Core
      const landmarkSpots = [
        { x: 2050, z: 1850, h: 640 },
        { x: 2780, z: 1850, h: 560 },
        { x: 1850, z: 2950, h: 510 }
      ];
      for (const lm of landmarkSpots) {
        if (!isNearRoad(lm.x, lm.z, waypoints, roadWidth * 0.95)) {
          const lod = new THREE.LOD();
          const highGroup = new THREE.Group();
          const base = new THREE.Mesh(new THREE.BoxGeometry(130, lm.h, 130), buildingMat);
          base.position.y = lm.h / 2;
          const spire = new THREE.Mesh(
            new THREE.CylinderGeometry(3, 14, 95, 8),
            new THREE.MeshStandardMaterial({
              color: 0xe2e8f0,
              emissive: 0xf43f5e,
              emissiveIntensity: 1.8
            })
          );
          spire.position.y = lm.h + 47;
          highGroup.add(base, spire);
          lod.addLevel(highGroup, 0);

          const lowMesh = new THREE.Mesh(new THREE.BoxGeometry(130, lm.h, 130), buildingMat);
          lowMesh.position.y = lm.h / 2;
          lod.addLevel(lowMesh, 1800);
          lod.position.set(lm.x, 0, lm.z);
          group.add(lod);

          void loadBuildingGltf('tower').then((gltfBuilding) => {
            if (!gltfBuilding) return;
            base.visible = false;
            spire.visible = false;
            gltfBuilding.scale.setScalar(25);
            highGroup.add(gltfBuilding);
          });
        }
      }
    } else {
      const buildingCount = 34;
      const glassInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        buildingMat,
        buildingCount
      );
      for (let i = 0; i < buildingCount; i++) {
        const a = (i / buildingCount) * Math.PI * 2;
        const dist = i % 2 === 0 ? 1160 + (i % 3) * 160 : 540 + (i % 3) * 110;
        const bx = worldWidth / 2 + Math.cos(a) * dist;
        const bz = worldHeight / 2 + Math.sin(a) * dist;
        if (isNearRoad(bx, bz, waypoints, roadWidth * 0.9)) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          glassInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const bw = 95 + (i % 4) * 35;
        const bd = 95 + ((i + 2) % 4) * 30;
        const bh = 180 + (i % 5) * 90;

        dummy.position.set(bx, bh / 2, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(bw, bh, bd);
        dummy.updateMatrix();
        glassInst.setMatrixAt(i, dummy.matrix);
      }
      glassInst.instanceMatrix.needsUpdate = true;
      group.add(glassInst);
    }

    // Broader Multi-Road City Avenue Grid (intersecting cross-streets & sidewalks)
    const avenueMat = asphaltMat;
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.86,
      metalness: 0.06
    });
    const avenueDashMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.78
    });
    const avenueXs = isMetroOpen
      ? [1200, 2400, 3600]
      : [780, 1520];
    const avenueZs = isMetroOpen
      ? [1200, 2400, 3600]
      : [680, 1180];

    for (const ax of avenueXs) {
      const roadStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(115, worldHeight - 160),
        avenueMat
      );
      roadStrip.rotation.x = -Math.PI / 2;
      roadStrip.position.set(ax, 0.035, worldHeight / 2);
      roadStrip.receiveShadow = true;
      group.add(roadStrip);

      const walk = new THREE.Mesh(
        new THREE.PlaneGeometry(142, worldHeight - 160),
        sidewalkMat
      );
      walk.rotation.x = -Math.PI / 2;
      walk.position.set(ax, 0.02, worldHeight / 2);
      walk.receiveShadow = true;
      group.add(walk);

      const centerLine = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, worldHeight - 220),
        avenueDashMat
      );
      centerLine.rotation.x = -Math.PI / 2;
      centerLine.position.set(ax, 0.045, worldHeight / 2);
      group.add(centerLine);
    }

    for (const az of avenueZs) {
      const roadStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(worldWidth - 160, 115),
        avenueMat
      );
      roadStrip.rotation.x = -Math.PI / 2;
      roadStrip.position.set(worldWidth / 2, 0.038, az);
      roadStrip.receiveShadow = true;
      group.add(roadStrip);

      const walk = new THREE.Mesh(
        new THREE.PlaneGeometry(worldWidth - 160, 142),
        sidewalkMat
      );
      walk.rotation.x = -Math.PI / 2;
      walk.position.set(worldWidth / 2, 0.022, az);
      walk.receiveShadow = true;
      group.add(walk);

      const centerLine = new THREE.Mesh(
        new THREE.PlaneGeometry(worldWidth - 220, 2.4),
        avenueDashMat
      );
      centerLine.rotation.x = -Math.PI / 2;
      centerLine.position.set(worldWidth / 2, 0.048, az);
      group.add(centerLine);
    }

    // Intersections with Zebra Crosswalks & Animated Traffic Lights
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.78
    });
    const intersectionTs = isMetroOpen
      ? [0.14, 0.28, 0.44, 0.58, 0.74, 0.88]
      : [0.22, 0.52, 0.8];
    intersectionTs.forEach((tVal, idx) => {
      const pt = curve.getPointAt(tVal);
      const tan = curve.getTangentAt(tVal);
      const angle = Math.atan2(tan.z, tan.x);

      // Zebra Crosswalk Stripes
      const cwGroup = new THREE.Group();
      cwGroup.position.set(pt.x, 0.08, pt.z);
      cwGroup.rotation.y = -angle;
      for (let s = -4; s <= 4; s++) {
        const stripe = new THREE.Mesh(
          new THREE.PlaneGeometry(24, 5.5),
          stripeMat
        );
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(0, 0, s * 14);
        cwGroup.add(stripe);
      }
      group.add(cwGroup);

      // Traffic Light Gantry Post
      const redMat = new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0xef4444,
        emissiveIntensity: 0.1
      });
      const amberMat = new THREE.MeshStandardMaterial({
        color: 0x78350f,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.1
      });
      const greenMat = new THREE.MeshStandardMaterial({
        color: 0x14532d,
        emissive: 0x22c55e,
        emissiveIntensity: 2.2
      });

      const tlGroup = new THREE.Group();
      const sideX = pt.x - tan.z * (roadWidth * 0.5 + 14);
      const sideZ = pt.z + tan.x * (roadWidth * 0.5 + 14);
      tlGroup.position.set(sideX, 0, sideZ);
      tlGroup.rotation.y = -angle;

      const tlPole = new THREE.Mesh(
        new THREE.CylinderGeometry(1.2, 1.5, 36, 8),
        poleMat
      );
      tlPole.position.y = 18;
      const tlArm = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 2.0, 32),
        poleMat
      );
      tlArm.position.set(0, 35, -14);
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 13, 4.8),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 })
      );
      housing.position.set(0, 31, -24);

      const lensGeo = new THREE.SphereGeometry(1.3, 10, 10);
      const rLens = new THREE.Mesh(lensGeo, redMat);
      rLens.position.set(-1.6, 34.5, -24);
      const aLens = new THREE.Mesh(lensGeo, amberMat);
      aLens.position.set(-1.6, 31.0, -24);
      const gLens = new THREE.Mesh(lensGeo, greenMat);
      gLens.position.set(-1.6, 27.5, -24);

      tlGroup.add(tlPole, tlArm, housing, rLens, aLens, gLens);
      group.add(tlGroup);

      trafficLights.push({
        x: pt.x,
        z: pt.z,
        angle,
        cycleOffset: idx * 5.0,
        state: 'green',
        redMat,
        amberMat,
        greenMat
      });
    });
  }

  const updateTrafficLights = (elapsedSec: number) => {
    for (const tl of trafficLights) {
      const cycle = (elapsedSec + tl.cycleOffset) % 14;
      if (cycle < 7) {
        tl.state = 'green';
        tl.greenMat.emissiveIntensity = 2.6;
        tl.amberMat.emissiveIntensity = 0.08;
        tl.redMat.emissiveIntensity = 0.08;
      } else if (cycle < 9) {
        tl.state = 'amber';
        tl.greenMat.emissiveIntensity = 0.08;
        tl.amberMat.emissiveIntensity = 2.6;
        tl.redMat.emissiveIntensity = 0.08;
      } else {
        tl.state = 'red';
        tl.greenMat.emissiveIntensity = 0.08;
        tl.amberMat.emissiveIntensity = 0.08;
        tl.redMat.emissiveIntensity = 2.8;
      }
    }
  };

  const updateEnvironment = (elapsedSec: number) => {
    rainUniforms.uTime.value = elapsedSec;
  };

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

  return {
    group,
    boostPads: boostPadVisuals,
    atmosphere,
    asphaltMat,
    waterMat,
    streetLampMat,
    trafficLights,
    updateTrafficLights,
    updateEnvironment,
    dispose
  };
}
