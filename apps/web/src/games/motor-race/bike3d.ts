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
  nameSprite: THREE.Sprite;
  dispose: () => void;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;

function getShadowTexture(): THREE.CanvasTexture {
  if (!cachedShadowTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    cachedShadowTex = new THREE.CanvasTexture(c);
  }
  return cachedShadowTex;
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

  // Brake disc rotor
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.35, 0.18, 18),
    discMat
  );
  disc.rotation.x = Math.PI / 2;
  disc.position.z = 0.82;
  wheel.add(disc);

  // 3 spokes for visible rotation
  const spokeGeo = new THREE.BoxGeometry(3.2, 0.32, 0.35);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeo, alloyMat);
    spoke.rotation.z = (i * Math.PI) / 3;
    wheel.add(spoke);
  }

  return wheel;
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

  const shadowTex = getShadowTexture();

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

  const primaryColor = new THREE.Color(colorHex || '#c2410c');
  const fairingMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    metalness: 0.78,
    roughness: 0.18,
    envMapIntensity: 1.25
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
    envMapIntensity: 1.3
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
  const smokedGlassMat = new THREE.MeshStandardMaterial({
    color: 0x141a21,
    metalness: 0.9,
    roughness: 0.08,
    transparent: true,
    opacity: 0.84
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: 0xfff3d6,
    emissiveIntensity: 0.75,
    roughness: 0.15
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    emissive: 0xdc2626,
    emissiveIntensity: 0.55,
    roughness: 0.2
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  // Detailed wheels with brake discs & spokes
  const rearWheel = buildWheelGroup(tireMat, alloyMat, discMat);
  rearWheel.position.set(-7.6, 3.25, 0);
  pitchGroup.add(rearWheel);

  const frontWheel = buildWheelGroup(tireMat, alloyMat, discMat);
  frontWheel.position.set(8.2, 3.25, 0);
  pitchGroup.add(frontWheel);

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

  // Sculpted fuel tank + side fairings + tail cowl
  const tank = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.8, 3.8), fairingMat);
  tank.position.set(1.8, 7.2, 0);
  tank.castShadow = true;
  pitchGroup.add(tank);

  const sideFairingGeo = new THREE.BoxGeometry(8.2, 3.4, 4.4);
  const sideFairing = new THREE.Mesh(sideFairingGeo, fairingMat);
  sideFairing.position.set(3.2, 5.6, 0);
  sideFairing.castShadow = true;
  pitchGroup.add(sideFairing);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.35, 5.8, 12), fairingMat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(10.0, 6.4, 0);
  nose.castShadow = true;
  pitchGroup.add(nose);

  const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.8, 3.0), fairingMat);
  tailCowl.position.set(-4.8, 7.2, 0);
  tailCowl.rotation.z = 0.22;
  tailCowl.castShadow = true;
  pitchGroup.add(tailCowl);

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

  // Headlight & brake taillight
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 2.1), headLightMat);
  headlight.position.set(12.2, 6.3, 0);
  pitchGroup.add(headlight);

  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.0, 2.1), tailLightMat);
  taillight.position.set(-7.6, 7.8, 0);
  pitchGroup.add(taillight);

  // Angled titanium/carbon exhaust canister
  const exhaustCan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.82, 6.2, 10),
    chromeMat
  );
  exhaustCan.rotation.z = Math.PI / 2 + 0.18;
  exhaustCan.position.set(-6.4, 4.4, 2.15);
  pitchGroup.add(exhaustCan);

  const flameGeo = new THREE.ConeGeometry(0.85, 5.0, 8);
  flameGeo.rotateZ(Math.PI / 2);
  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-10.8, 4.9, 2.15);
  flameLeft.visible = false;
  pitchGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(-10.8, 4.3, -1.6);
  flameRight.visible = false;
  pitchGroup.add(flameRight);

  // Articulated Rider in racing leathers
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
  const helmetMat = new THREE.MeshStandardMaterial({
    color: isLocal ? 0xf3f4f6 : primaryColor,
    metalness: 0.55,
    roughness: 0.16,
    envMapIntensity: 1.2
  });

  // Thighs gripping tank
  const thighGeo = new THREE.BoxGeometry(4.4, 1.8, 1.4);
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(thighGeo, leatherMat);
    thigh.position.set(-1.6, 7.6, side * 2.1);
    thigh.rotation.z = -0.35;
    thigh.castShadow = true;
    pitchGroup.add(thigh);
  }

  // Torso tucked forward
  const torso = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.2, 4.4), leatherMat);
  torso.position.set(-0.6, 9.8, 0);
  torso.rotation.z = -0.38;
  torso.castShadow = true;
  pitchGroup.add(torso);

  // Shoulder pads + arms reaching to handlebars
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

  // Glossy helmet + smoked visor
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
