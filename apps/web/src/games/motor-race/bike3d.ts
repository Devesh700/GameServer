import * as THREE from 'three';

export interface Bike3DVisual {
  root: THREE.Group;
  slipGroup: THREE.Group;
  leanGroup: THREE.Group;
  pitchGroup: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  tailLightMat: THREE.MeshStandardMaterial;
  headlightSpot?: THREE.SpotLight;
  nameSprite: THREE.Sprite;
  dispose: () => void;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedTailEmissiveTex: THREE.CanvasTexture | null = null;
let cachedHeadEmissiveTex: THREE.CanvasTexture | null = null;
let cachedBeamTex: THREE.CanvasTexture | null = null;

function getSharedTextures(): {
  shadowTex: THREE.CanvasTexture;
  tailEmissiveTex: THREE.CanvasTexture;
  headEmissiveTex: THREE.CanvasTexture;
  beamTex: THREE.CanvasTexture;
} {
  if (!cachedShadowTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    cachedShadowTex = new THREE.CanvasTexture(c);
  }

  if (!cachedTailEmissiveTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#140000';
      ctx.fillRect(0, 0, 64, 32);
      // Multi-segment LED taillight bar
      ctx.fillStyle = '#ff2a2a';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(4 + i * 10, 6, 7, 20);
      }
      ctx.fillStyle = '#ff9999';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(5 + i * 10, 12, 5, 8);
      }
    }
    cachedTailEmissiveTex = new THREE.CanvasTexture(c);
  }

  if (!cachedHeadEmissiveTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 64, 32);
      // Dual projector LED rings
      for (const cx of [18, 46]) {
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, 16, 10, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(cx, 16, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    cachedHeadEmissiveTex = new THREE.CanvasTexture(c);
  }

  if (!cachedBeamTex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 32, 128, 32);
      grad.addColorStop(0, 'rgba(235, 244, 255, 0.36)');
      grad.addColorStop(0.5, 'rgba(210, 230, 255, 0.14)');
      grad.addColorStop(1, 'rgba(210, 230, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 27);
      ctx.lineTo(128, 2);
      ctx.lineTo(128, 62);
      ctx.lineTo(0, 37);
      ctx.closePath();
      ctx.fill();
    }
    cachedBeamTex = new THREE.CanvasTexture(c);
  }

  return {
    shadowTex: cachedShadowTex,
    tailEmissiveTex: cachedTailEmissiveTex,
    headEmissiveTex: cachedHeadEmissiveTex,
    beamTex: cachedBeamTex
  };
}

function createNameplateTexture(text: string, isLocal: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = isLocal ? 'rgba(15, 23, 42, 0.85)' : 'rgba(24, 24, 27, 0.72)';
    ctx.beginPath();
    ctx.roundRect(16, 12, 224, 40, 10);
    ctx.fill();

    if (isLocal) {
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(text.slice(0, 18), 128, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildWheelGroup(
  tireMat: THREE.Material,
  alloyMat: THREE.Material,
  discMat: THREE.Material
): THREE.Group {
  const wheel = new THREE.Group();

  const tire = new THREE.Mesh(
    new THREE.TorusGeometry(2.55, 0.88, 12, 24),
    tireMat
  );
  tire.castShadow = true;
  wheel.add(tire);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.75, 1.4, 16),
    alloyMat
  );
  rim.rotation.x = Math.PI / 2;
  wheel.add(rim);

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.35, 0.18, 18),
    discMat
  );
  disc.rotation.x = Math.PI / 2;
  disc.position.z = 0.82;
  wheel.add(disc);

  const spokeGeo = new THREE.BoxGeometry(3.2, 0.32, 0.35);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeo, alloyMat);
    spoke.rotation.z = (i * Math.PI) / 3;
    wheel.add(spoke);
  }

  return wheel;
}

function createSculptedFairingGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-6.2, 5.2);
  shape.quadraticCurveTo(-2.5, 8.2, 1.8, 8.3);
  shape.quadraticCurveTo(5.8, 8.1, 10.6, 6.4);
  shape.quadraticCurveTo(12.2, 5.6, 11.4, 4.3);
  shape.lineTo(2.4, 3.8);
  shape.quadraticCurveTo(-2.4, 4.0, -6.2, 5.2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 3.4,
    bevelEnabled: true,
    bevelThickness: 0.45,
    bevelSize: 0.4,
    bevelSegments: 3
  });
  geo.translate(0, 0, -1.7);
  return geo;
}

export function createBike3D(
  displayName: string,
  colorHex: string,
  isLocal: boolean
): Bike3DVisual {
  const root = new THREE.Group();
  const slipGroup = new THREE.Group();
  const leanGroup = new THREE.Group();
  const pitchGroup = new THREE.Group();
  root.add(slipGroup);
  slipGroup.add(leanGroup);
  leanGroup.add(pitchGroup);

  const { shadowTex, tailEmissiveTex, headEmissiveTex, beamTex } =
    getSharedTextures();

  // Soft ground contact shadow
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 12),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.12, 0);
  slipGroup.add(contactShadow);

  // Volumetric distance-attenuated headlight ground beam cone
  const headlightBeam = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 24),
    new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  headlightBeam.rotation.x = -Math.PI / 2;
  headlightBeam.position.set(44, 0.15, 0);
  slipGroup.add(headlightBeam);

  const primaryColor = new THREE.Color(colorHex || '#c2410c');

  // PBR clearcoat material for glossy bike fairing
  const fairingMat = new THREE.MeshPhysicalMaterial({
    color: primaryColor,
    metalness: 0.8,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.4
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22,
    metalness: 0.3,
    roughness: 0.55
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.92,
    roughness: 0.12,
    envMapIntensity: 1.35
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    metalness: 0.82,
    roughness: 0.24
  });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    metalness: 0.88,
    roughness: 0.3
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x151618,
    roughness: 0.9,
    metalness: 0.04
  });
  const smokedGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x141a21,
    metalness: 0.9,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.84
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveMap: headEmissiveTex,
    emissiveIntensity: 2.2,
    roughness: 0.15
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    emissive: 0xff2222,
    emissiveMap: tailEmissiveTex,
    emissiveIntensity: 1.4,
    roughness: 0.2
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  // Wheels + sculpted wheel fenders/huggers
  const rearWheel = buildWheelGroup(tireMat, alloyMat, discMat);
  rearWheel.position.set(-7.6, 3.25, 0);
  pitchGroup.add(rearWheel);

  const frontWheel = buildWheelGroup(tireMat, alloyMat, discMat);
  frontWheel.position.set(8.2, 3.25, 0);
  pitchGroup.add(frontWheel);

  // Rounded front fender & rear tire hugger (open-ended cylinder arc)
  const fenderGeo = new THREE.CylinderGeometry(
    3.65,
    3.65,
    2.2,
    14,
    1,
    true,
    -Math.PI * 0.35,
    Math.PI * 0.7
  );
  fenderGeo.rotateX(Math.PI / 2);
  const frontFender = new THREE.Mesh(fenderGeo, fairingMat);
  frontFender.position.set(8.2, 3.25, 0);
  frontFender.rotation.z = -0.35;
  pitchGroup.add(frontFender);

  const rearHugger = new THREE.Mesh(fenderGeo, carbonMat);
  rearHugger.position.set(-7.6, 3.25, 0);
  rearHugger.rotation.z = 0.25;
  pitchGroup.add(rearHugger);

  // Rear swingarm
  const swingarmGeo = new THREE.BoxGeometry(7.2, 0.9, 0.7);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(swingarmGeo, alloyMat);
    arm.position.set(-4.2, 3.4, side * 1.45);
    arm.rotation.z = 0.08;
    pitchGroup.add(arm);
  }

  // Twin chrome front forks
  const forkGeo = new THREE.CylinderGeometry(0.32, 0.36, 7.6, 10);
  for (const side of [-1, 1]) {
    const fork = new THREE.Mesh(forkGeo, chromeMat);
    fork.position.set(6.8, 6.2, side * 1.35);
    fork.rotation.z = 0.36;
    fork.castShadow = true;
    pitchGroup.add(fork);
  }

  // Engine & carbon frame
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.2, 3.4), carbonMat);
  engineBlock.position.set(-0.2, 4.6, 0);
  engineBlock.castShadow = true;
  pitchGroup.add(engineBlock);

  // Sculpted aerodynamic fairing body
  const sculptedFairing = new THREE.Mesh(createSculptedFairingGeometry(), fairingMat);
  sculptedFairing.castShadow = true;
  pitchGroup.add(sculptedFairing);

  // Tinted windscreen
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 3.1), smokedGlassMat);
  windscreen.position.set(6.4, 8.7, 0);
  windscreen.rotation.z = -0.58;
  pitchGroup.add(windscreen);

  // Handlebars + grips
  const handlebars = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 7.8, 8), alloyMat);
  handlebars.rotation.x = Math.PI / 2;
  handlebars.position.set(5.3, 8.6, 0);
  pitchGroup.add(handlebars);

  // Projector headlight & LED taillight with emissiveMaps
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 2.4), headLightMat);
  headlight.position.set(11.7, 5.9, 0);
  pitchGroup.add(headlight);

  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 2.4), tailLightMat);
  taillight.position.set(-6.7, 6.0, 0);
  pitchGroup.add(taillight);

  // Local bike SpotLight with real distance decay & penumbra
  let headlightSpot: THREE.SpotLight | undefined;
  if (isLocal) {
    headlightSpot = new THREE.SpotLight(0xeef6ff, 35, 240, Math.PI / 5.2, 0.55, 2);
    headlightSpot.position.set(12.2, 6.2, 0);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(65, 0, 0);
    pitchGroup.add(spotTarget);
    headlightSpot.target = spotTarget;
    pitchGroup.add(headlightSpot);
  }

  // Angled titanium exhaust canister
  const exhaustCan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.82, 6.2, 10),
    chromeMat
  );
  exhaustCan.rotation.z = Math.PI / 2 + 0.18;
  exhaustCan.position.set(-6.4, 4.4, 2.15);
  pitchGroup.add(exhaustCan);

  const flameGeo = new THREE.ConeGeometry(0.85, 5.2, 8);
  flameGeo.rotateZ(Math.PI / 2);
  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-10.8, 4.9, 2.15);
  flameLeft.visible = false;
  pitchGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(-10.8, 4.3, -1.6);
  flameRight.visible = false;
  pitchGroup.add(flameRight);

  // Articulated Rider in racing leathers + clearcoat helmet
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x17181c,
    roughness: 0.7,
    metalness: 0.1
  });
  const leatherAccentMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.45,
    metalness: 0.25
  });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: isLocal ? 0xf3f4f6 : primaryColor,
    metalness: 0.6,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.3
  });

  const thighGeo = new THREE.BoxGeometry(4.4, 1.8, 1.4);
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(thighGeo, leatherMat);
    thigh.position.set(-1.6, 7.6, side * 2.1);
    thigh.rotation.z = -0.35;
    thigh.castShadow = true;
    pitchGroup.add(thigh);
  }

  const torso = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.2, 4.4), leatherMat);
  torso.position.set(-0.6, 9.8, 0);
  torso.rotation.z = -0.38;
  torso.castShadow = true;
  pitchGroup.add(torso);

  const armGeo = new THREE.BoxGeometry(4.6, 1.2, 1.2);
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(1.15, 8, 8), leatherAccentMat);
    shoulder.position.set(1.6, 10.6, side * 2.2);
    pitchGroup.add(shoulder);

    const arm = new THREE.Mesh(armGeo, leatherMat);
    arm.position.set(3.6, 9.6, side * 2.6);
    arm.rotation.z = -0.45;
    arm.rotation.y = side * 0.24;
    pitchGroup.add(arm);
  }

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(2.05, 16, 14), helmetMat);
  helmet.position.set(2.6, 11.8, 0);
  helmet.castShadow = true;
  pitchGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 2.75), smokedGlassMat);
  visor.position.set(3.85, 11.8, 0);
  pitchGroup.add(visor);

  // Nameplate Sprite
  const nameTex = createNameplateTexture(
    isLocal ? `${displayName} (YOU)` : displayName,
    isLocal
  );
  const spriteMat = new THREE.SpriteMaterial({ map: nameTex, transparent: true });
  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.set(0, 19.5, 0);
  nameSprite.scale.set(26, 6.5, 1);
  root.add(nameSprite);

  return {
    root,
    slipGroup,
    leanGroup,
    pitchGroup,
    frontWheel,
    rearWheel,
    flameLeft,
    flameRight,
    tailLightMat,
    headlightSpot,
    nameSprite,
    dispose() {
      nameTex.dispose();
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
    }
  };
}
