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

function getShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.2)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  cachedShadowTex = new THREE.CanvasTexture(canvas);
  return cachedShadowTex;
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
      ? 'rgba(15, 23, 42, 0.82)'
      : 'rgba(15, 23, 42, 0.65)';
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
 * Builds a sculpted multi-part sports car oriented along +X (with +Y up).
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

  // Metallic automotive clearcoat paint (reflects scene.environment cubemap)
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: 0.82,
    roughness: 0.18,
    envMapIntensity: 1.25
  });
  // Dark smoked glass cabin
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x0a0e14,
    metalness: 0.92,
    roughness: 0.08,
    envMapIntensity: 1.35
  });
  // Carbon / matte aero trim
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x181b20,
    metalness: 0.4,
    roughness: 0.5
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.35,
    roughness: 0.3
  });
  // Matte rubber tires
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x151618,
    roughness: 0.92,
    metalness: 0.04
  });
  // Chrome/Alloy multi-spoke rims
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.16,
    envMapIntensity: 1.3
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.5,
    roughness: 0.35
  });
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.88,
    roughness: 0.22
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.95,
    roughness: 0.2
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xdc2626,
    emissiveIntensity: 0.7,
    roughness: 0.25
  });
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.6,
    transparent: true,
    opacity: 0.82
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

  // Main Sculpted Chassis
  const lowerBody = new THREE.Mesh(
    new THREE.BoxGeometry(38, 5.6, 19.6),
    bodyMat
  );
  lowerBody.position.set(0, 5.2, 0);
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
    new THREE.BoxGeometry(13, 3.2, 18.2),
    bodyMat
  );
  hood.position.set(14.5, 4.9, 0);
  hood.rotation.z = -0.17;
  hood.castShadow = true;
  bodyPivot.add(hood);

  // Side Skirts
  for (const zSign of [-1, 1]) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(20, 1.4, 1.2),
      trimMat
    );
    skirt.position.set(0, 2.6, zSign * 10.2);
    bodyPivot.add(skirt);

    // Flared Front & Rear Fenders / Wheel Arches
    for (const xPos of [-12, 12]) {
      const arch = new THREE.Mesh(
        new THREE.BoxGeometry(9.5, 3.2, 1.8),
        bodyMat
      );
      arch.position.set(xPos, 5.4, zSign * 10.1);
      arch.castShadow = true;
      bodyPivot.add(arch);
    }

    // Side Mirrors
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.4, 2.2),
      bodyMat
    );
    mirror.position.set(5.5, 8.6, zSign * 10.2);
    bodyPivot.add(mirror);
  }

  // Subtle Racing Stripe
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.35, 3.4),
    stripeMat
  );
  stripe.position.set(0, 8.15, 0);
  bodyPivot.add(stripe);

  // Smoked Glass Cabin + Sloped Windshield
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(16, 4.8, 14.4),
    cabinMat
  );
  cabin.position.set(-2, 10.2, 0);
  cabin.castShadow = true;
  bodyPivot.add(cabin);

  // Rear Diffuser & Dual Chrome Exhaust Pipes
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

  // Realistic Headlights & Taillights
  for (const zOffset of [-6.5, 6.5]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.7, 3.6),
      headlightMat
    );
    hl.position.set(19.6, 5.1, zOffset);
    bodyPivot.add(hl);

    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.7, 4.0),
      taillightMat
    );
    tl.position.set(-19.3, 5.8, zOffset);
    bodyPivot.add(tl);
  }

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
