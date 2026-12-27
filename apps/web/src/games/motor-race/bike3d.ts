import * as THREE from 'three';

export interface Bike3DVisual {
  root: THREE.Group;
  slipGroup: THREE.Group;
  leanGroup: THREE.Group;
  pitchGroup: THREE.Group;
  frontWheel: THREE.Mesh;
  rearWheel: THREE.Mesh;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  exhaustHalo: THREE.Mesh;
  tailLightMat: THREE.MeshStandardMaterial;
  tailHaloMat: THREE.MeshBasicMaterial;
  nameSprite: THREE.Sprite;
  dispose: () => void;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedBeamTex: THREE.CanvasTexture | null = null;
let cachedHaloTex: THREE.CanvasTexture | null = null;

function getSharedBikeTextures(): {
  shadowTex: THREE.CanvasTexture;
  beamTex: THREE.CanvasTexture;
  haloTex: THREE.CanvasTexture;
} {
  if (!cachedShadowTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    cachedShadowTex = new THREE.CanvasTexture(c);
  }

  if (!cachedBeamTex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 32, 128, 32);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.38)');
      grad.addColorStop(0.55, 'rgba(254, 240, 138, 0.14)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 26);
      ctx.lineTo(128, 2);
      ctx.lineTo(128, 62);
      ctx.lineTo(0, 38);
      ctx.closePath();
      ctx.fill();
    }
    cachedBeamTex = new THREE.CanvasTexture(c);
  }

  if (!cachedHaloTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    cachedHaloTex = new THREE.CanvasTexture(c);
  }

  return {
    shadowTex: cachedShadowTex,
    beamTex: cachedBeamTex,
    haloTex: cachedHaloTex
  };
}

function createNameplateTexture(text: string, isLocal: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = isLocal ? 'rgba(14, 165, 233, 0.85)' : 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.roundRect(16, 12, 224, 40, 12);
    ctx.fill();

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

  const { shadowTex, beamTex, haloTex } = getSharedBikeTextures();

  // Soft ground contact shadow under the bike
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 13),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.12, 0);
  slipGroup.add(contactShadow);

  // Headlight ground beam projected ahead onto asphalt
  const headlightBeam = new THREE.Mesh(
    new THREE.PlaneGeometry(58, 22),
    new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  headlightBeam.rotation.x = -Math.PI / 2;
  headlightBeam.position.set(40, 0.16, 0);
  slipGroup.add(headlightBeam);

  const primaryColor = new THREE.Color(colorHex || '#f97316');
  const fairingMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    metalness: 0.45,
    roughness: 0.25
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.7,
    roughness: 0.35
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.9
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.8,
    roughness: 0.15,
    transparent: true,
    opacity: 0.75
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfef08a,
    emissiveIntensity: 1.8
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.8
  });
  const tailHaloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: 0xef4444,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(3.2, 3.2, 2.2, 16);
  wheelGeo.rotateX(Math.PI / 2);

  const rearWheel = new THREE.Mesh(wheelGeo, tireMat);
  rearWheel.position.set(-7.5, 3.2, 0);
  pitchGroup.add(rearWheel);

  const frontWheel = new THREE.Mesh(wheelGeo, tireMat);
  frontWheel.position.set(8, 3.2, 0);
  pitchGroup.add(frontWheel);

  // Chassis / Engine block
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(13, 4.2, 3.4), darkMetalMat);
  chassis.position.set(0, 4.5, 0);
  pitchGroup.add(chassis);

  // Main fairing & fuel tank
  const fairing = new THREE.Mesh(new THREE.BoxGeometry(14, 3.6, 4.2), fairingMat);
  fairing.position.set(1.5, 6.8, 0);
  pitchGroup.add(fairing);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6, 8), fairingMat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(10, 6.5, 0);
  pitchGroup.add(nose);

  // Windscreen
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 3.2), glassMat);
  windscreen.position.set(6.5, 8.8, 0);
  windscreen.rotation.z = -0.55;
  pitchGroup.add(windscreen);

  // Handlebars
  const handlebars = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 8, 8), darkMetalMat);
  handlebars.rotation.x = Math.PI / 2;
  handlebars.position.set(5.5, 8.5, 0);
  pitchGroup.add(handlebars);

  // Headlight + additive halo
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 2.2), headLightMat);
  headlight.position.set(12.2, 6.4, 0);
  pitchGroup.add(headlight);

  const headHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 7),
    new THREE.MeshBasicMaterial({
      map: haloTex,
      color: 0xfef08a,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  headHalo.rotation.y = Math.PI / 2;
  headHalo.position.set(12.9, 6.4, 0);
  pitchGroup.add(headHalo);

  // Taillight + additive glow halo
  const taillight = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 2.4), tailLightMat);
  taillight.position.set(-6.8, 7.2, 0);
  pitchGroup.add(taillight);

  const tailHalo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), tailHaloMat);
  tailHalo.rotation.y = -Math.PI / 2;
  tailHalo.position.set(-7.6, 7.2, 0);
  pitchGroup.add(tailHalo);

  // Twin exhaust pipes + nitro flame cones + additive exhaust halo
  const exhaustGeo = new THREE.CylinderGeometry(0.6, 0.7, 5, 8);
  exhaustGeo.rotateZ(Math.PI / 2);
  const exL = new THREE.Mesh(exhaustGeo, darkMetalMat);
  exL.position.set(-7.5, 4.2, -2.2);
  pitchGroup.add(exL);
  const exR = new THREE.Mesh(exhaustGeo, darkMetalMat);
  exR.position.set(-7.5, 4.2, 2.2);
  pitchGroup.add(exR);

  const flameGeo = new THREE.ConeGeometry(1.15, 7, 8);
  flameGeo.rotateZ(Math.PI / 2);
  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-13, 4.2, -2.2);
  flameLeft.visible = false;
  pitchGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(-13, 4.2, 2.2);
  flameRight.visible = false;
  pitchGroup.add(flameRight);

  const exhaustHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({
      map: haloTex,
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  exhaustHalo.rotation.y = -Math.PI / 2;
  exhaustHalo.position.set(-12, 4.2, 0);
  exhaustHalo.visible = false;
  pitchGroup.add(exhaustHalo);

  // 3D Rider
  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.6
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: isLocal ? 0xf8fafc : primaryColor,
    metalness: 0.5,
    roughness: 0.2
  });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(6.5, 3.6, 4.6), jacketMat);
  torso.position.set(-0.5, 9.8, 0);
  torso.rotation.z = -0.35;
  pitchGroup.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 12), helmetMat);
  helmet.position.set(2.5, 11.8, 0);
  pitchGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 2.8), glassMat);
  visor.position.set(3.8, 11.8, 0);
  pitchGroup.add(visor);

  // Nameplate Sprite
  const nameTex = createNameplateTexture(
    isLocal ? `${displayName} (YOU)` : displayName,
    isLocal
  );
  const spriteMat = new THREE.SpriteMaterial({ map: nameTex, transparent: true });
  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.set(0, 19, 0);
  nameSprite.scale.set(28, 7, 1);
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
    exhaustHalo,
    tailLightMat,
    tailHaloMat,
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
