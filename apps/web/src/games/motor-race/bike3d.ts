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
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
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

  // Soft ground contact shadow under the bike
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
    metalness: 0.75,
    roughness: 0.22
  });
  const carbonChassisMat = new THREE.MeshStandardMaterial({
    color: 0x1c1f24,
    metalness: 0.25,
    roughness: 0.65
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    metalness: 0.8,
    roughness: 0.25
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x161719,
    roughness: 0.9,
    metalness: 0.05
  });
  const smokedGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1e242b,
    metalness: 0.85,
    roughness: 0.12,
    transparent: true,
    opacity: 0.82
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: 0xfff3d6,
    emissiveIntensity: 0.7,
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

  // Matte rubber tires + alloy rims
  const wheelGeo = new THREE.CylinderGeometry(3.2, 3.2, 2.2, 18);
  wheelGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(1.9, 1.9, 2.3, 12);
  rimGeo.rotateX(Math.PI / 2);

  const rearWheel = new THREE.Mesh(wheelGeo, tireMat);
  rearWheel.position.set(-7.5, 3.2, 0);
  const rearRim = new THREE.Mesh(rimGeo, alloyMat);
  rearWheel.add(rearRim);
  pitchGroup.add(rearWheel);

  const frontWheel = new THREE.Mesh(wheelGeo, tireMat);
  frontWheel.position.set(8, 3.2, 0);
  const frontRim = new THREE.Mesh(rimGeo, alloyMat);
  frontWheel.add(frontRim);
  pitchGroup.add(frontWheel);

  // Matte carbon chassis / engine block
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(13, 4.2, 3.4), carbonChassisMat);
  chassis.position.set(0, 4.5, 0);
  pitchGroup.add(chassis);

  // Metallic painted fairing & fuel tank
  const fairing = new THREE.Mesh(new THREE.BoxGeometry(14, 3.6, 4.2), fairingMat);
  fairing.position.set(1.5, 6.8, 0);
  pitchGroup.add(fairing);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6, 10), fairingMat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(10, 6.5, 0);
  pitchGroup.add(nose);

  // Smoked windscreen
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 3.2), smokedGlassMat);
  windscreen.position.set(6.5, 8.8, 0);
  windscreen.rotation.z = -0.55;
  pitchGroup.add(windscreen);

  // Alloy handlebars
  const handlebars = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 8, 8), alloyMat);
  handlebars.rotation.x = Math.PI / 2;
  handlebars.position.set(5.5, 8.5, 0);
  pitchGroup.add(handlebars);

  // Realistic headlight & brake taillight
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 2.1), headLightMat);
  headlight.position.set(12.2, 6.4, 0);
  pitchGroup.add(headlight);

  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 2.2), tailLightMat);
  taillight.position.set(-6.8, 7.2, 0);
  pitchGroup.add(taillight);

  // Twin brushed-steel exhaust pipes + compact exhaust flame cones
  const exhaustGeo = new THREE.CylinderGeometry(0.55, 0.68, 5, 8);
  exhaustGeo.rotateZ(Math.PI / 2);
  const exL = new THREE.Mesh(exhaustGeo, alloyMat);
  exL.position.set(-7.5, 4.2, -2.2);
  pitchGroup.add(exL);
  const exR = new THREE.Mesh(exhaustGeo, alloyMat);
  exR.position.set(-7.5, 4.2, 2.2);
  pitchGroup.add(exR);

  const flameGeo = new THREE.ConeGeometry(0.85, 5.2, 8);
  flameGeo.rotateZ(Math.PI / 2);
  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-12.2, 4.2, -2.2);
  flameLeft.visible = false;
  pitchGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(-12.2, 4.2, 2.2);
  flameRight.visible = false;
  pitchGroup.add(flameRight);

  // Dark leather rider suit + glossy helmet
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x1a1b1f,
    roughness: 0.75,
    metalness: 0.08
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: isLocal ? 0xe5e7eb : primaryColor,
    metalness: 0.45,
    roughness: 0.2
  });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(6.5, 3.6, 4.6), leatherMat);
  torso.position.set(-0.5, 9.8, 0);
  torso.rotation.z = -0.35;
  pitchGroup.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 12), helmetMat);
  helmet.position.set(2.5, 11.8, 0);
  pitchGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 2.8), smokedGlassMat);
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
