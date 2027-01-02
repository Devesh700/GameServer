import * as THREE from 'three';
import type { CarSpec } from './physics/VehiclePhysics';
import { loadCarGltf } from './assetLoader';

export type DetachablePartKey =
  | 'frontBumper'
  | 'rearBumper'
  | 'hood'
  | 'leftDoor'
  | 'rightDoor';

export interface CarMesh3D {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Mesh[];
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheelMounts: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  wheelBaseY: number;
  exhaustFlames: THREE.Mesh[];
  flameMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  lightbarRed?: THREE.MeshStandardMaterial;
  lightbarBlue?: THREE.MeshStandardMaterial;
  nameplate: THREE.Sprite;
  parts: Record<DetachablePartKey, THREE.Mesh>;
  detachedParts: Set<DetachablePartKey>;
  applyDamage: (health01: number) => void;
  deformZone: (zone: 'front' | 'rear' | 'left' | 'right', intensity: number) => void;
  resetParts: () => void;
  dispose: () => void;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedConeTex: THREE.CanvasTexture | null = null;
let cachedTaillightEmissive: THREE.CanvasTexture | null = null;
let cachedHeadlightEmissive: THREE.CanvasTexture | null = null;
let cachedArchGeo: THREE.ExtrudeGeometry | null = null;

// Shared static materials (never cloned per car)
let sharedMats: {
  cabin: THREE.MeshPhysicalMaterial;
  trim: THREE.MeshStandardMaterial;
  stripe: THREE.MeshPhysicalMaterial;
  wheel: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  disc: THREE.MeshStandardMaterial;
  caliper: THREE.MeshStandardMaterial;
  exhaust: THREE.MeshStandardMaterial;
  shadow: THREE.MeshStandardMaterial;
  cone: THREE.MeshStandardMaterial;
} | null = null;

const sharedBodyMats = new Map<string, THREE.MeshPhysicalMaterial>();
const sharedGeos = new Map<string, THREE.BufferGeometry>();

function getSharedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = sharedGeos.get(key);
  if (!g) {
    g = factory();
    sharedGeos.set(key, g);
  }
  return g;
}

function getSharedBodyMat(colorHex: number): THREE.MeshPhysicalMaterial {
  const key = colorHex.toString(16);
  let m = sharedBodyMats.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      metalness: 0.75,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35
    });
    sharedBodyMats.set(key, m);
  }
  return m;
}

function getSharedMaterials() {
  if (sharedMats) return sharedMats;
  sharedMats = {
    cabin: new THREE.MeshPhysicalMaterial({
      color: 0x090d12,
      metalness: 0.9,
      roughness: 0.1,
      transparent: true,
      opacity: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.4
    }),
    trim: new THREE.MeshStandardMaterial({
      color: 0x16191e,
      metalness: 0.45,
      roughness: 0.48
    }),
    stripe: new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.35,
      roughness: 0.25,
      clearcoat: 0.8
    }),
    wheel: new THREE.MeshStandardMaterial({
      color: 0x141517,
      roughness: 0.9,
      metalness: 0.0
    }),
    rim: new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.92,
      roughness: 0.14,
      envMapIntensity: 1.35
    }),
    disc: new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.85,
      roughness: 0.32
    }),
    caliper: new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.5,
      roughness: 0.35
    }),
    exhaust: new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.9,
      roughness: 0.2
    }),
    shadow: new THREE.MeshStandardMaterial({
      map: getShadowTexture(),
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      depthWrite: false
    }),
    cone: new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: 0xe0f2fe,
      emissiveMap: getHeadlightConeTexture(),
      emissiveIntensity: 0.95,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  };
  return sharedMats;
}

function getShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  cachedShadowTex = new THREE.CanvasTexture(canvas);
  return cachedShadowTex;
}

function getHeadlightConeTexture(): THREE.CanvasTexture {
  if (cachedConeTex) return cachedConeTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 64, 128, 64);
    grad.addColorStop(0, 'rgba(226, 240, 255, 0.45)');
    grad.addColorStop(0.45, 'rgba(226, 240, 255, 0.14)');
    grad.addColorStop(1, 'rgba(226, 240, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 50);
    ctx.lineTo(128, 6);
    ctx.lineTo(128, 122);
    ctx.lineTo(0, 78);
    ctx.closePath();
    ctx.fill();
  }
  cachedConeTex = new THREE.CanvasTexture(canvas);
  return cachedConeTex;
}

function getTaillightEmissiveMap(): THREE.CanvasTexture {
  if (cachedTaillightEmissive) return cachedTaillightEmissive;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#200000';
    ctx.fillRect(0, 0, 128, 32);
    // Segmented LED light-bar
    for (let x = 6; x < 122; x += 14) {
      ctx.fillStyle = '#ff2a2a';
      ctx.fillRect(x, 6, 9, 20);
    }
  }
  cachedTaillightEmissive = new THREE.CanvasTexture(canvas);
  return cachedTaillightEmissive;
}

function getHeadlightEmissiveMap(): THREE.CanvasTexture {
  if (cachedHeadlightEmissive) return cachedHeadlightEmissive;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 64, 32);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(4, 5, 22, 22);
    ctx.fillRect(36, 5, 22, 22);
  }
  cachedHeadlightEmissive = new THREE.CanvasTexture(canvas);
  return cachedHeadlightEmissive;
}

function createRoundedWheelArchGeometry(): THREE.ExtrudeGeometry {
  if (cachedArchGeo) return cachedArchGeo;
  const shape = new THREE.Shape();
  // Outer curved fender profile
  shape.moveTo(-6.2, 0);
  shape.absarc(0, 0, 6.2, Math.PI, 0, true);
  shape.lineTo(4.6, 0);
  shape.absarc(0, 0, 4.6, 0, Math.PI, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.2,
    bevelEnabled: true,
    bevelThickness: 0.45,
    bevelSize: 0.4,
    bevelSegments: 2,
    curveSegments: 14
  });
  geo.center();
  cachedArchGeo = geo;
  return geo;
}

function createNameplateTexture(
  text: string,
  isLocal: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = isLocal
      ? 'rgba(15, 23, 42, 0.85)'
      : 'rgba(15, 23, 42, 0.68)';
    ctx.beginPath();
    ctx.roundRect(16, 12, 224, 40, 10);
    ctx.fill();

    ctx.strokeStyle = isLocal ? '#eab308' : '#64748b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.font = isLocal
      ? 'bold 21px system-ui, -apple-system, sans-serif'
      : '600 19px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isLocal ? '#fef08a' : '#f1f5f9';
    ctx.fillText(text.slice(0, 16), 128, 33);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function parseColor(hex: string): number {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return 0x3b82f6;
  return Number.parseInt(hex.slice(1), 16);
}

/**
 * Builds a sculpted multi-part sports car with PBR clearcoat paint,
 * rounded ExtrudeGeometry wheel arches, emissive LED light maps,
 * and volumetric headlight beam + SpotLight falloff.
 */
export function createCarMesh3D(
  displayName: string,
  vehicleColor: string,
  isLocal: boolean,
  carId: CarSpec['id'] = 'sports'
): CarMesh3D {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const isSuv = carId === 'suv';
  const isSedan = carId === 'sedan';
  const isPolice = carId === 'police';

  const bodyColor = isPolice ? 0x0f172a : parseColor(vehicleColor);
  const rideHeight = isSuv ? 2.2 : isSedan || isPolice ? 0.8 : 0;
  const wheelRadius = isSuv ? 5.0 : 4.2;
  const bodyHeight = isSuv ? 7.6 : isSedan || isPolice ? 6.0 : 5.4;
  const cabinHeight = isSuv ? 6.2 : isSedan || isPolice ? 5.4 : 4.8;
  const cabinLength = isSuv ? 22 : isSedan || isPolice ? 19 : 16;

  const mats = getSharedMaterials();
  const bodyMat = getSharedBodyMat(bodyColor);
  const cabinMat = mats.cabin;
  const trimMat = mats.trim;
  const stripeMat = mats.stripe;
  const wheelMat = mats.wheel;
  const rimMat = mats.rim;
  const caliperMat = mats.caliper;
  const exhaustMat = mats.exhaust;
  const discMat = mats.disc;

  // Per-car emissive materials (for independent brake/light/flame modulation)
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveMap: getHeadlightEmissiveMap(),
    emissiveIntensity: 2.2,
    roughness: 0.15
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xff1e1e,
    emissiveMap: getTaillightEmissiveMap(),
    emissiveIntensity: 1.4,
    roughness: 0.2
  });

  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    transparent: true,
    opacity: 0.85
  });

  // Soft Ground Contact Shadow
  const shadowMesh = new THREE.Mesh(
    getSharedGeo('shadowPlane', () => new THREE.PlaneGeometry(50, 30)),
    mats.shadow
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.12, 0);
  bodyPivot.add(shadowMesh);

  // Volumetric distance-attenuated Headlight Beam Cone
  const coneMesh = new THREE.Mesh(
    getSharedGeo('conePlane', () => new THREE.PlaneGeometry(115, 42)),
    mats.cone
  );
  coneMesh.rotation.x = -Math.PI / 2;
  coneMesh.position.set(76, 0.16, 0);
  bodyPivot.add(coneMesh);

  // Physical SpotLight with decay: 2 for local player car
  if (isLocal) {
    const spot = new THREE.SpotLight(0xeef6ff, 4800, 340, 0.46, 0.58, 2);
    spot.position.set(18, 7, 0);
    spot.target.position.set(120, 0, 0);
    bodyPivot.add(spot);
    bodyPivot.add(spot.target);
  }

  // Main Sculpted Chassis
  const lowerBody = new THREE.Mesh(
    new THREE.BoxGeometry(38, bodyHeight, 19.2),
    bodyMat
  );
  lowerBody.position.set(0, 5.1 + rideHeight, 0);
  lowerBody.castShadow = true;
  bodyPivot.add(lowerBody);

  // Low Front Bumper / Splitter / SUV Skidplate / Police Push-Bar (Detachable)
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(isPolice ? 4.2 : 6, isSuv ? 2.4 : 1.6, 20.4),
    trimMat
  );
  frontBumper.position.set(19.5, 2.7 + rideHeight * 0.5, 0);
  frontBumper.castShadow = true;
  bodyPivot.add(frontBumper);

  // Rear Bumper (Detachable)
  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, isSuv ? 2.6 : 1.9, 20.2),
    trimMat
  );
  rearBumper.position.set(-19.5, 3.0 + rideHeight * 0.5, 0);
  rearBumper.castShadow = true;
  bodyPivot.add(rearBumper);

  // Left & Right Doors (Detachable)
  const doorGeo = getSharedGeo('carDoor', () => new THREE.BoxGeometry(15.5, 4.4, 1.1));
  const leftDoor = new THREE.Mesh(doorGeo, bodyMat);
  leftDoor.position.set(0, 5.2 + rideHeight, -9.8);
  leftDoor.castShadow = true;
  bodyPivot.add(leftDoor);

  const rightDoor = new THREE.Mesh(doorGeo, bodyMat);
  rightDoor.position.set(0, 5.2 + rideHeight, 9.8);
  rightDoor.castShadow = true;
  bodyPivot.add(rightDoor);

  // Optional GLTF Model Override from /public/assets/cars/<carId>.glb
  void loadCarGltf(carId).then((gltfRoot) => {
    if (!gltfRoot) return;
    lowerBody.visible = false;
    hood.visible = false;
    frontBumper.visible = false;
    rearBumper.visible = false;
    leftDoor.visible = false;
    rightDoor.visible = false;
    gltfRoot.scale.setScalar(10);
    bodyPivot.add(gltfRoot);
  });

  if (isPolice) {
    const pushBar = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 4.2, 13.5),
      trimMat
    );
    pushBar.position.set(21.2, 4.8 + rideHeight, 0);
    bodyPivot.add(pushBar);
  }

  // Sloped Hood
  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(13, 3.2, 18.0),
    isPolice ? stripeMat : bodyMat
  );
  hood.position.set(14.5, 4.9 + rideHeight + (isSuv ? 1.4 : 0), 0);
  hood.rotation.z = isSuv ? -0.07 : -0.17;
  hood.castShadow = true;
  bodyPivot.add(hood);

  // Rounded ExtrudeGeometry Wheel Arches & Flared Fenders
  const archGeo = createRoundedWheelArchGeometry();
  for (const zSign of [-1, 1]) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(18, 1.4, 1.2),
      trimMat
    );
    skirt.position.set(0, 2.6 + rideHeight, zSign * 10.2);
    bodyPivot.add(skirt);

    for (const xPos of [-12, 12]) {
      const arch = new THREE.Mesh(archGeo, bodyMat);
      arch.position.set(xPos, 4.5 + rideHeight * 0.7, zSign * 10.1);
      arch.castShadow = true;
      bodyPivot.add(arch);
    }

    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.4, 2.2),
      bodyMat
    );
    mirror.position.set(5.5, 8.6 + rideHeight, zSign * 10.2);
    bodyPivot.add(mirror);
  }

  // Racing Stripe / Police White Doors
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(isPolice ? 17 : 34, isPolice ? 5.6 : 0.35, isPolice ? 19.6 : 3.4),
    stripeMat
  );
  stripe.position.set(isPolice ? -1 : 0, isPolice ? 5.2 + rideHeight : 8.0 + rideHeight, 0);
  bodyPivot.add(stripe);

  // Smoked Glass Cabin
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(cabinLength, cabinHeight, 14.4),
    cabinMat
  );
  cabin.position.set(isSuv ? -3.5 : -2, 10.1 + rideHeight + (isSuv ? 1.2 : 0), 0);
  cabin.castShadow = true;
  bodyPivot.add(cabin);

  // SUV Roof Rails or Police Lightbar
  let lightbarRed: THREE.MeshStandardMaterial | undefined;
  let lightbarBlue: THREE.MeshStandardMaterial | undefined;

  if (isSuv) {
    for (const zSign of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(19, 0.9, 1.0), trimMat);
      rail.position.set(-3.5, 14.8 + rideHeight, zSign * 5.8);
      bodyPivot.add(rail);
    }
  } else if (isPolice) {
    lightbarRed = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 2.2
    });
    lightbarBlue = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x3b82f6,
      emissiveIntensity: 2.2
    });
    const lbBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 11.2), trimMat);
    lbBase.position.set(-1.5, 13.4 + rideHeight, 0);
    bodyPivot.add(lbBase);

    const lbR = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.1, 4.8), lightbarRed);
    lbR.position.set(-1.5, 14.1 + rideHeight, -3.0);
    bodyPivot.add(lbR);

    const lbB = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.1, 4.8), lightbarBlue);
    lbB.position.set(-1.5, 14.1 + rideHeight, 3.0);
    bodyPivot.add(lbB);
  }

  // Rear Diffuser & Dual Exhausts
  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.2, 17.5),
    trimMat
  );
  diffuser.position.set(-19.2, 2.9 + rideHeight * 0.6, 0);
  bodyPivot.add(diffuser);

  const exhaustGeo = new THREE.CylinderGeometry(1.1, 1.1, 3.5, 10);
  for (const zOffset of [-4.5, 4.5]) {
    const pipe = new THREE.Mesh(exhaustGeo, exhaustMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-20.4, 3.0 + rideHeight * 0.6, zOffset);
    bodyPivot.add(pipe);
  }

  // Carbon Rear Wing (sports) or Lip Spoiler (sedan/police)
  if (!isSuv) {
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(carId === 'sports' ? 4.8 : 2.8, 1.1, 20.6),
      trimMat
    );
    wing.position.set(-18.2, (carId === 'sports' ? 11.8 : 9.1) + rideHeight, 0);
    wing.castShadow = true;
    bodyPivot.add(wing);

    if (carId === 'sports') {
      for (const zOffset of [-6, 6]) {
        const strut = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 3.8, 1.1),
          trimMat
        );
        strut.position.set(-17.6, 9.6 + rideHeight, zOffset);
        bodyPivot.add(strut);
      }
    }
  }

  // Emissive LED Headlights & Taillight Bar
  for (const zOffset of [-6.5, 6.5]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.8, 3.8),
      headlightMat
    );
    hl.position.set(19.6, 5.1 + rideHeight, zOffset);
    bodyPivot.add(hl);
  }

  const rearLightBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1.7, 15.5),
    taillightMat
  );
  rearLightBar.position.set(-19.3, 5.9 + rideHeight, 0);
  bodyPivot.add(rearLightBar);

  // Dual Exhaust Flames
  const exhaustFlames: THREE.Mesh[] = [];
  for (const zOffset of [-4.5, 4.5]) {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(1.7, 11, 8),
      flameMat
    );
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-26.5, 3.0, zOffset);
    flame.visible = false;
    bodyPivot.add(flame);
    exhaustFlames.push(flame);
  }

  // 4 Spinning Wheels with Multi-Spoke Alloy Rims, Ventilated Brake Discs & Calipers (shared geometries)
  const wheels: THREE.Mesh[] = [];
  const wKey = String(wheelRadius);
  const wheelGeo = getSharedGeo(`wheel-${wKey}`, () => new THREE.CylinderGeometry(wheelRadius, wheelRadius, 3.4, 18));
  const rimGeo = getSharedGeo(`rim-${wKey}`, () => new THREE.CylinderGeometry(wheelRadius * 0.6, wheelRadius * 0.6, 3.55, 12));
  const discGeo = getSharedGeo(`disc-${wKey}`, () => new THREE.CylinderGeometry(wheelRadius * 0.48, wheelRadius * 0.48, 0.7, 14));
  const spokeGeo = getSharedGeo(`spoke-${wKey}`, () => new THREE.BoxGeometry(wheelRadius * 1.1, 3.65, 0.55));
  const caliperGeo = getSharedGeo('caliper', () => new THREE.BoxGeometry(2.0, 2.2, 1.2));

  const makeWheel = () => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    w.castShadow = true;
    const r = new THREE.Mesh(rimGeo, rimMat);
    w.add(r);
    const disc = new THREE.Mesh(discGeo, discMat);
    w.add(disc);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.y = (s * Math.PI) / 3;
      w.add(spoke);
    }
    wheels.push(w);
    return w;
  };

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(12, wheelRadius, -10.5);
  frontLeftPivot.add(makeWheel());
  const flCal = new THREE.Mesh(caliperGeo, caliperMat);
  flCal.position.set(-1.2, 0.5, 0);
  frontLeftPivot.add(flCal);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(12, wheelRadius, 10.5);
  frontRightPivot.add(makeWheel());
  const frCal = new THREE.Mesh(caliperGeo, caliperMat);
  frCal.position.set(-1.2, 0.5, 0);
  frontRightPivot.add(frCal);
  root.add(frontRightPivot);

  const rearLeftMount = new THREE.Group();
  rearLeftMount.position.set(-12, wheelRadius, -10.5);
  rearLeftMount.add(makeWheel());
  const rlCal = new THREE.Mesh(caliperGeo, caliperMat);
  rlCal.position.set(1.2, 0.5, 0);
  rearLeftMount.add(rlCal);
  root.add(rearLeftMount);

  const rearRightMount = new THREE.Group();
  rearRightMount.position.set(-12, wheelRadius, 10.5);
  rearRightMount.add(makeWheel());
  const rrCal = new THREE.Mesh(caliperGeo, caliperMat);
  rrCal.position.set(1.2, 0.5, 0);
  rearRightMount.add(rrCal);
  root.add(rearRightMount);

  const wheelMounts: [THREE.Group, THREE.Group, THREE.Group, THREE.Group] = [
    frontLeftPivot,
    frontRightPivot,
    rearLeftMount,
    rearRightMount
  ];

  // Damage deformation & detachable parts state
  const detachedParts = new Set<DetachablePartKey>();
  const parts: Record<DetachablePartKey, THREE.Mesh> = {
    frontBumper,
    rearBumper,
    hood,
    leftDoor,
    rightDoor
  };
  const baseTransforms: Record<
    DetachablePartKey,
    { x: number; y: number; z: number; rx: number; ry: number; rz: number }
  > = {
    frontBumper: {
      x: frontBumper.position.x,
      y: frontBumper.position.y,
      z: frontBumper.position.z,
      rx: frontBumper.rotation.x,
      ry: frontBumper.rotation.y,
      rz: frontBumper.rotation.z
    },
    rearBumper: {
      x: rearBumper.position.x,
      y: rearBumper.position.y,
      z: rearBumper.position.z,
      rx: rearBumper.rotation.x,
      ry: rearBumper.rotation.y,
      rz: rearBumper.rotation.z
    },
    hood: {
      x: hood.position.x,
      y: hood.position.y,
      z: hood.position.z,
      rx: hood.rotation.x,
      ry: hood.rotation.y,
      rz: hood.rotation.z
    },
    leftDoor: {
      x: leftDoor.position.x,
      y: leftDoor.position.y,
      z: leftDoor.position.z,
      rx: leftDoor.rotation.x,
      ry: leftDoor.rotation.y,
      rz: leftDoor.rotation.z
    },
    rightDoor: {
      x: rightDoor.position.x,
      y: rightDoor.position.y,
      z: rightDoor.position.z,
      rx: rightDoor.rotation.x,
      ry: rightDoor.rotation.y,
      rz: rightDoor.rotation.z
    }
  };

  const applyDamage = (health01: number) => {
    const dmg = Math.max(0, Math.min(1, 1 - health01));
    if (!detachedParts.has('hood')) {
      hood.position.y = baseTransforms.hood.y - dmg * 0.85;
      hood.rotation.z = baseTransforms.hood.rz + dmg * 0.18;
    }
    if (!detachedParts.has('frontBumper')) {
      frontBumper.position.y = baseTransforms.frontBumper.y - dmg * 0.7;
      frontBumper.rotation.y = baseTransforms.frontBumper.ry + dmg * 0.1;
    }
    headlightMat.emissiveIntensity = health01 <= 0.05 ? 0.1 : 2.2 - dmg * 1.4;
  };

  const deformZone = (
    zone: 'front' | 'rear' | 'left' | 'right',
    intensity: number
  ) => {
    const amt = Math.min(1, Math.max(0.15, intensity));
    if (zone === 'front') {
      if (!detachedParts.has('frontBumper')) {
        frontBumper.position.x -= amt * 1.1;
        frontBumper.rotation.z += (Math.random() - 0.5) * 0.18 * amt;
      }
      if (!detachedParts.has('hood')) {
        hood.rotation.z += 0.14 * amt;
        hood.position.y += 0.45 * amt;
      }
    } else if (zone === 'rear' && !detachedParts.has('rearBumper')) {
      rearBumper.position.x += amt * 1.1;
      rearBumper.rotation.y += (Math.random() - 0.5) * 0.2 * amt;
    } else if (zone === 'left' && !detachedParts.has('leftDoor')) {
      leftDoor.position.z += 0.7 * amt;
      leftDoor.rotation.x += 0.12 * amt;
    } else if (zone === 'right' && !detachedParts.has('rightDoor')) {
      rightDoor.position.z -= 0.7 * amt;
      rightDoor.rotation.x -= 0.12 * amt;
    }
  };

  const resetParts = () => {
    detachedParts.clear();
    (Object.keys(parts) as DetachablePartKey[]).forEach((k) => {
      const m = parts[k];
      const b = baseTransforms[k];
      m.visible = true;
      m.position.set(b.x, b.y, b.z);
      m.rotation.set(b.rx, b.ry, b.rz);
    });
    headlightMat.emissiveIntensity = 2.2;
  };

  // Floating Nameplate
  const labelText = isLocal ? `${displayName} (You)` : displayName;
  const spriteTex = createNameplateTexture(labelText, isLocal);
  const spriteMat = new THREE.SpriteMaterial({
    map: spriteTex,
    transparent: true,
    depthTest: false
  });
  const nameplate = new THREE.Sprite(spriteMat);
  nameplate.scale.set(40, 10, 1);
  nameplate.position.set(0, 23, 0);
  root.add(nameplate);

  const dispose = () => {
    spriteTex.dispose();
    spriteMat.dispose();
    headlightMat.dispose();
    taillightMat.dispose();
    flameMat.dispose();
    lightbarRed?.dispose();
    lightbarBlue?.dispose();
  };

  return {
    root,
    bodyPivot,
    wheels,
    frontLeftPivot,
    frontRightPivot,
    wheelMounts,
    wheelBaseY: wheelRadius,
    exhaustFlames,
    flameMat,
    taillightMat,
    lightbarRed,
    lightbarBlue,
    nameplate,
    parts,
    detachedParts,
    applyDamage,
    deformZone,
    resetParts,
    dispose
  };
}
