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
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.25)');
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
 * Builds a real-world metallic sports car oriented along +X (with +Y up).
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

  // Metallic automotive clearcoat paint
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: 0.78,
    roughness: 0.2
  });
  // Dark smoked glass cabin
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    metalness: 0.9,
    roughness: 0.1
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22,
    metalness: 0.45,
    roughness: 0.5
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.3,
    roughness: 0.35
  });
  // Matte rubber tires
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x161719,
    roughness: 0.9,
    metalness: 0.05
  });
  // Alloy rims
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xb0b7c0,
    metalness: 0.85,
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

  // Lower wedge chassis
  const lowerBody = new THREE.Mesh(
    new THREE.BoxGeometry(38, 6.2, 20),
    bodyMat
  );
  lowerBody.position.set(0, 5.4, 0);
  bodyPivot.add(lowerBody);

  // Sloped front hood
  const frontNose = new THREE.Mesh(
    new THREE.BoxGeometry(12, 3.8, 18.4),
    bodyMat
  );
  frontNose.position.set(16, 4.4, 0);
  frontNose.rotation.z = -0.18;
  bodyPivot.add(frontNose);

  // Subtle racing stripe
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(35, 0.4, 3.6),
    stripeMat
  );
  stripe.position.set(0, 8.65, 0);
  bodyPivot.add(stripe);

  // Smoked glass cabin
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(17, 5.2, 14.5),
    cabinMat
  );
  cabin.position.set(-2, 10.6, 0);
  bodyPivot.add(cabin);

  // Carbon rear wing + twin struts
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 1.2, 20.5),
    trimMat
  );
  wing.position.set(-18, 12, 0);
  bodyPivot.add(wing);

  for (const zOffset of [-6, 6]) {
    const strut = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 3.8, 1.2),
      trimMat
    );
    strut.position.set(-17.5, 9.8, zOffset);
    bodyPivot.add(strut);
  }

  // Realistic Headlights & Taillights (no cartoon neon orbs)
  for (const zOffset of [-6.5, 6.5]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.8, 3.6),
      headlightMat
    );
    hl.position.set(19.4, 5.4, zOffset);
    bodyPivot.add(hl);

    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.8, 4.0),
      taillightMat
    );
    tl.position.set(-19.1, 6.0, zOffset);
    bodyPivot.add(tl);
  }

  // Dual Exhaust Flames (visible only during boost/mini-turbo)
  const exhaustFlames: THREE.Mesh[] = [];
  for (const zOffset of [-4.5, 4.5]) {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(1.8, 11, 8),
      flameMat
    );
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-25, 4.4, zOffset);
    flame.visible = false;
    bodyPivot.add(flame);
    exhaustFlames.push(flame);
  }

  // 4 Spinning Wheels with Alloy Rims
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(4.2, 4.2, 3.4, 16);
  const rimGeo = new THREE.CylinderGeometry(2.3, 2.3, 3.6, 10);

  const makeWheel = () => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    const r = new THREE.Mesh(rimGeo, rimMat);
    w.add(r);
    wheels.push(w);
    return w;
  };

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(12, 4.2, -10.5);
  frontLeftPivot.add(makeWheel());
  bodyPivot.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(12, 4.2, 10.5);
  frontRightPivot.add(makeWheel());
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
