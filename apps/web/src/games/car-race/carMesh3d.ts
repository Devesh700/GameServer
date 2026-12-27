import * as THREE from 'three';

export interface CarMesh3D {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Mesh[];
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  exhaustFlames: THREE.Mesh[];
  flameMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  nameplate: THREE.Sprite;
  dispose: () => void;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedConeTex: THREE.CanvasTexture | null = null;
let cachedTaillightEmissive: THREE.CanvasTexture | null = null;
let cachedHeadlightEmissive: THREE.CanvasTexture | null = null;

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
  isLocal: boolean
): CarMesh3D {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const bodyColor = parseColor(vehicleColor);

  // PBR Clearcoat automotive paint
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    metalness: 0.82,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.35
  });

  // Dark smoked glass cabin
  const cabinMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a0e14,
    metalness: 0.92,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.4
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    metalness: 0.45,
    roughness: 0.48
  });

  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.35,
    roughness: 0.25,
    clearcoat: 0.8
  });

  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x141517,
    roughness: 0.92,
    metalness: 0.04
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.92,
    roughness: 0.14,
    envMapIntensity: 1.35
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.5,
    roughness: 0.35
  });

  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.9,
    roughness: 0.2
  });

  // Emissive maps for LED headlights & taillights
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
    new THREE.PlaneGeometry(50, 30),
    new THREE.MeshBasicMaterial({
      map: getShadowTexture(),
      transparent: true,
      depthWrite: false
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.12, 0);
  bodyPivot.add(shadowMesh);

  // Volumetric distance-attenuated Headlight Beam Cone
  const coneMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(115, 42),
    new THREE.MeshBasicMaterial({
      map: getHeadlightConeTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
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
    new THREE.BoxGeometry(38, 5.4, 19.2),
    bodyMat
  );
  lowerBody.position.set(0, 5.1, 0);
  lowerBody.castShadow = true;
  bodyPivot.add(lowerBody);

  // Low Front Splitter
  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(6, 1.1, 20.6),
    trimMat
  );
  splitter.position.set(19.5, 2.5, 0);
  splitter.castShadow = true;
  bodyPivot.add(splitter);

  // Sloped Hood
  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(13, 3.2, 18.0),
    bodyMat
  );
  hood.position.set(14.5, 4.9, 0);
  hood.rotation.z = -0.17;
  hood.castShadow = true;
  bodyPivot.add(hood);

  // Rounded ExtrudeGeometry Wheel Arches & Flared Fenders
  const archGeo = createRoundedWheelArchGeometry();
  for (const zSign of [-1, 1]) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(18, 1.4, 1.2),
      trimMat
    );
    skirt.position.set(0, 2.6, zSign * 10.2);
    bodyPivot.add(skirt);

    for (const xPos of [-12, 12]) {
      const arch = new THREE.Mesh(archGeo, bodyMat);
      arch.position.set(xPos, 4.5, zSign * 10.1);
      arch.castShadow = true;
      bodyPivot.add(arch);
    }

    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.4, 2.2),
      bodyMat
    );
    mirror.position.set(5.5, 8.6, zSign * 10.2);
    bodyPivot.add(mirror);
  }

  // Racing Stripe
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.35, 3.4),
    stripeMat
  );
  stripe.position.set(0, 8.0, 0);
  bodyPivot.add(stripe);

  // Smoked Glass Cabin
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(16, 4.8, 14.4),
    cabinMat
  );
  cabin.position.set(-2, 10.1, 0);
  cabin.castShadow = true;
  bodyPivot.add(cabin);

  // Rear Diffuser & Dual Exhausts
  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.2, 17.5),
    trimMat
  );
  diffuser.position.set(-19.2, 2.9, 0);
  bodyPivot.add(diffuser);

  const exhaustGeo = new THREE.CylinderGeometry(1.1, 1.1, 3.5, 10);
  for (const zOffset of [-4.5, 4.5]) {
    const pipe = new THREE.Mesh(exhaustGeo, exhaustMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-20.4, 3.0, zOffset);
    bodyPivot.add(pipe);
  }

  // Carbon Rear Wing + Twin Struts
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 1.1, 20.6),
    trimMat
  );
  wing.position.set(-18.2, 11.8, 0);
  wing.castShadow = true;
  bodyPivot.add(wing);

  for (const zOffset of [-6, 6]) {
    const strut = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 3.8, 1.1),
      trimMat
    );
    strut.position.set(-17.6, 9.6, zOffset);
    bodyPivot.add(strut);
  }

  // Emissive LED Headlights & Taillight Bar
  for (const zOffset of [-6.5, 6.5]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.8, 3.8),
      headlightMat
    );
    hl.position.set(19.6, 5.1, zOffset);
    bodyPivot.add(hl);
  }

  const rearLightBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1.7, 15.5),
    taillightMat
  );
  rearLightBar.position.set(-19.3, 5.9, 0);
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

  // 4 Spinning Wheels with Multi-Spoke Alloy Rims & Brake Calipers
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(4.2, 4.2, 3.4, 18);
  const rimGeo = new THREE.CylinderGeometry(2.5, 2.5, 3.55, 12);
  const spokeGeo = new THREE.BoxGeometry(4.6, 3.65, 0.55);
  const caliperGeo = new THREE.BoxGeometry(2.0, 2.2, 1.2);

  const makeWheel = () => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    w.castShadow = true;
    const r = new THREE.Mesh(rimGeo, rimMat);
    w.add(r);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.y = (s * Math.PI) / 3;
      w.add(spoke);
    }
    wheels.push(w);
    return w;
  };

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(12, 4.2, -10.5);
  frontLeftPivot.add(makeWheel());
  const flCal = new THREE.Mesh(caliperGeo, caliperMat);
  flCal.position.set(-1.2, 0.5, 0);
  frontLeftPivot.add(flCal);
  bodyPivot.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(12, 4.2, 10.5);
  frontRightPivot.add(makeWheel());
  const frCal = new THREE.Mesh(caliperGeo, caliperMat);
  frCal.position.set(-1.2, 0.5, 0);
  frontRightPivot.add(frCal);
  bodyPivot.add(frontRightPivot);

  const rearLeft = makeWheel();
  rearLeft.position.set(-12, 4.2, -10.5);
  bodyPivot.add(rearLeft);

  const rearRight = makeWheel();
  rearRight.position.set(-12, 4.2, 10.5);
  bodyPivot.add(rearRight);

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
    root.traverse((obj) => {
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
    root,
    bodyPivot,
    wheels,
    frontLeftPivot,
    frontRightPivot,
    exhaustFlames,
    flameMat,
    taillightMat,
    nameplate,
    dispose
  };
}
