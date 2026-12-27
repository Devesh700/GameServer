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
  taillightHalos: THREE.Mesh[];
  nameplate: THREE.Sprite;
  dispose: () => void;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedConeTex: THREE.CanvasTexture | null = null;
let cachedHaloTex: THREE.CanvasTexture | null = null;

function getShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.35)');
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
    grad.addColorStop(0, 'rgba(254, 249, 195, 0.42)');
    grad.addColorStop(0.5, 'rgba(254, 249, 195, 0.14)');
    grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 48);
    ctx.lineTo(128, 8);
    ctx.lineTo(128, 120);
    ctx.lineTo(0, 80);
    ctx.closePath();
    ctx.fill();
  }
  cachedConeTex = new THREE.CanvasTexture(canvas);
  return cachedConeTex;
}

function getHaloTexture(): THREE.CanvasTexture {
  if (cachedHaloTex) return cachedHaloTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    grad.addColorStop(0.4, 'rgba(255, 255, 255, 0.35)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  cachedHaloTex = new THREE.CanvasTexture(canvas);
  return cachedHaloTex;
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
      : 'rgba(15, 23, 42, 0.7)';
    ctx.beginPath();
    ctx.roundRect(16, 12, 224, 40, 12);
    ctx.fill();

    ctx.strokeStyle = isLocal ? '#facc15' : '#475569';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = isLocal
      ? 'bold 22px system-ui, -apple-system, sans-serif'
      : '600 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isLocal ? '#fde047' : '#e2e8f0';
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
 * Builds a sleek 3D sports car oriented along +X (with +Y up).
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

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: 0.6,
    roughness: 0.25
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.88,
    roughness: 0.12
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.5,
    roughness: 0.45
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.85
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.8,
    roughness: 0.25
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.9
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.9
  });
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.2,
    transparent: true,
    opacity: 0.9
  });

  // Soft Ground Contact Shadow
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 32),
    new THREE.MeshBasicMaterial({
      map: getShadowTexture(),
      transparent: true,
      depthWrite: false
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.12, 0);
  bodyPivot.add(shadowMesh);

  // Subtle Headlight Light-Cone on the asphalt
  const coneMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(95, 36),
    new THREE.MeshBasicMaterial({
      map: getHeadlightConeTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  coneMesh.rotation.x = -Math.PI / 2;
  coneMesh.position.set(66, 0.15, 0);
  bodyPivot.add(coneMesh);

  // Lower wedge chassis
  const lowerBody = new THREE.Mesh(
    new THREE.BoxGeometry(38, 6.5, 20),
    bodyMat
  );
  lowerBody.position.set(0, 5.5, 0);
  bodyPivot.add(lowerBody);

  // Sloped front nose
  const frontNose = new THREE.Mesh(
    new THREE.BoxGeometry(12, 4, 18),
    bodyMat
  );
  frontNose.position.set(16, 4.5, 0);
  frontNose.rotation.z = -0.18;
  bodyPivot.add(frontNose);

  // Racing stripe
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(36, 0.6, 4.2),
    stripeMat
  );
  stripe.position.set(0, 8.9, 0);
  bodyPivot.add(stripe);

  // Tinted cabin
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(17, 5.5, 14.5),
    cabinMat
  );
  cabin.position.set(-2, 10.8, 0);
  bodyPivot.add(cabin);

  // Rear wing + twin struts
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(5, 1.4, 21),
    trimMat
  );
  wing.position.set(-18, 12.2, 0);
  bodyPivot.add(wing);

  for (const zOffset of [-6, 6]) {
    const strut = new THREE.Mesh(
      new THREE.BoxGeometry(2, 4, 1.4),
      trimMat
    );
    strut.position.set(-17.5, 10, zOffset);
    bodyPivot.add(strut);
  }

  // Headlights, Taillights & Additive Glow Halos
  const haloTex = getHaloTexture();
  const headlightHaloMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    map: haloTex,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const taillightHaloMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    map: haloTex,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const taillightHalos: THREE.Mesh[] = [];
  for (const zOffset of [-6.5, 6.5]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2, 3.8),
      headlightMat
    );
    hl.position.set(19.5, 5.5, zOffset);
    bodyPivot.add(hl);

    const hlHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      headlightHaloMat
    );
    hlHalo.rotation.y = Math.PI / 2;
    hlHalo.position.set(20.6, 5.5, zOffset);
    bodyPivot.add(hlHalo);

    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2, 4.2),
      taillightMat
    );
    tl.position.set(-19.2, 6.2, zOffset);
    bodyPivot.add(tl);

    const tlHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9),
      taillightHaloMat
    );
    tlHalo.rotation.y = -Math.PI / 2;
    tlHalo.position.set(-20.4, 6.2, zOffset);
    bodyPivot.add(tlHalo);
    taillightHalos.push(tlHalo);
  }

  // Dual Nitro Exhaust Flames
  const exhaustFlames: THREE.Mesh[] = [];
  for (const zOffset of [-4.5, 4.5]) {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 14, 8),
      flameMat
    );
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-26, 4.5, zOffset);
    flame.visible = false;
    bodyPivot.add(flame);
    exhaustFlames.push(flame);
  }

  // 4 Spinning Wheels
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(4.2, 4.2, 3.4, 14);
  const rimGeo = new THREE.CylinderGeometry(2.2, 2.2, 3.6, 8);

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

  // Floating Nameplate (on root, unaffected by bodyPivot slip angle)
  const labelText = isLocal ? `${displayName} (You)` : displayName;
  const spriteTex = createNameplateTexture(labelText, isLocal);
  const spriteMat = new THREE.SpriteMaterial({
    map: spriteTex,
    transparent: true,
    depthTest: false
  });
  const nameplate = new THREE.Sprite(spriteMat);
  nameplate.scale.set(42, 10.5, 1);
  nameplate.position.set(0, 24, 0);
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
    taillightHalos,
    nameplate,
    dispose
  };
}
