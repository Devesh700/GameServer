import * as THREE from 'three';
import { TRACKS, type Vec2 } from '@gamehub/shared';
import { HIGHWAY_OBSTACLES } from './types';

export interface Track3DHandle {
  group: THREE.Group;
  boostPadRings: THREE.Mesh[];
  update: (timeSec: number) => void;
  dispose: () => void;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b2232';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle asphalt grain
    for (let i = 0; i < 1600; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 22 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgb(${v},${v + 5},${v + 14})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle lane edge lines
    ctx.fillStyle = 'rgba(248, 250, 252, 0.22)';
    ctx.fillRect(0, 8, 256, 4);
    ctx.fillRect(0, 244, 256, 4);

    // Dashed amber center highway line
    ctx.fillStyle = 'rgba(245, 158, 11, 0.78)';
    ctx.fillRect(16, 125, 96, 6);
    ctx.fillRect(144, 125, 96, 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const size = 16;
    for (let y = 0; y < 32; y += size) {
      for (let x = 0; x < 128; x += size) {
        const even = ((x / size) + (y / size)) % 2 === 0;
        ctx.fillStyle = even ? '#f8fafc' : '#0f172a';
        ctx.fillRect(x, y, size, size);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  return tex;
}

function buildRibbonGeometry(
  points: Vec2[],
  width: number,
  yHeight: number,
  uvLengthScale = 0.02
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const n = points.length;
  const halfW = width / 2;

  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.y - a.y;
    const segLen = Math.hypot(dx, dz) || 1;
    const nx = -dz / segLen;
    const nz = dx / segLen;

    const baseVert = i * 4;
    // Left A, Right A, Left B, Right B
    positions.push(
      a.x + nx * halfW, yHeight, a.y + nz * halfW,
      a.x - nx * halfW, yHeight, a.y - nz * halfW,
      b.x + nx * halfW, yHeight, b.y + nz * halfW,
      b.x - nx * halfW, yHeight, b.y - nz * halfW
    );
    for (let k = 0; k < 4; k++) {
      normals.push(0, 1, 0);
    }
    const uLen = segLen * uvLengthScale;
    uvs.push(0, 0, 0, 1, uLen, 0, uLen, 1);

    indices.push(
      baseVert, baseVert + 2, baseVert + 1,
      baseVert + 1, baseVert + 2, baseVert + 3
    );
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

export function buildMotorTrack3D(): Track3DHandle {
  const track = TRACKS['motor-race'];
  const group = new THREE.Group();
  const boostPadRings: THREE.Mesh[] = [];
  const textures: THREE.Texture[] = [];

  // Ground plane
  const groundTex = createGroundTexture();
  textures.push(groundTex);
  const groundGeo = new THREE.PlaneGeometry(5000, 5000);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.95,
    metalness: 0.05
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(track.worldWidth / 2, -0.05, track.worldHeight / 2);
  group.add(ground);

  // Corner joint discs so sharp corners have seamless asphalt & curb joins
  const cornerAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x1b2232,
    roughness: 0.85,
    metalness: 0.1
  });
  const cornerCurbMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.7
  });
  const jointRoadGeo = new THREE.CylinderGeometry(
    track.roadWidth / 2,
    track.roadWidth / 2,
    0.04,
    24
  );
  const jointCurbGeo = new THREE.CylinderGeometry(
    track.roadWidth / 2 + 8,
    track.roadWidth / 2 + 8,
    0.02,
    24
  );
  for (const wp of track.waypoints) {
    const curbDisc = new THREE.Mesh(jointCurbGeo, cornerCurbMat);
    curbDisc.position.set(wp.x, 0.01, wp.y);
    group.add(curbDisc);

    const roadDisc = new THREE.Mesh(jointRoadGeo, cornerAsphaltMat);
    roadDisc.position.set(wp.x, 0.03, wp.y);
    group.add(roadDisc);
  }

  // Curb ribbon
  const curbGeo = buildRibbonGeometry(track.waypoints, track.roadWidth + 16, 0.02, 0.02);
  const curbMesh = new THREE.Mesh(curbGeo, cornerCurbMat);
  group.add(curbMesh);

  // Main asphalt highway ribbon
  const asphaltTex = createAsphaltTexture();
  textures.push(asphaltTex);
  const roadGeo = buildRibbonGeometry(track.waypoints, track.roadWidth, 0.05, 0.018);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.78,
    metalness: 0.12
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  group.add(roadMesh);

  // Sleek outer guardrails & sparse streetlights along segments
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.6,
    roughness: 0.35
  });
  const railAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 0.5
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.7,
    roughness: 0.3
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 1.5
  });

  const pts = track.waypoints;
  const railOffset = track.roadWidth / 2 + 12;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.y - a.y;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const angle = Math.atan2(dz, dx);

    for (const side of [-1, 1]) {
      const midX = (a.x + b.x) / 2 + nx * railOffset * side;
      const midZ = (a.y + b.y) / 2 + nz * railOffset * side;

      const railGeo = new THREE.BoxGeometry(Math.max(10, len - 24), 2.4, 2);
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(midX, 3.2, midZ);
      rail.rotation.y = -angle;
      group.add(rail);

      const stripGeo = new THREE.BoxGeometry(Math.max(10, len - 24), 0.7, 2.2);
      const strip = new THREE.Mesh(stripGeo, railAccentMat);
      strip.position.set(midX, 3.8, midZ);
      strip.rotation.y = -angle;
      group.add(strip);
    }

    // Minimalist streetlight poles (1-2 per segment)
    const poleCount = len > 450 ? 2 : 1;
    for (let p = 0; p < poleCount; p++) {
      const t = (p + 0.5) / poleCount;
      const px = a.x + dx * t + nx * (railOffset + 8);
      const pz = a.y + dz * t + nz * (railOffset + 8);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 34, 8), poleMat);
      pole.position.set(px, 17, pz);
      group.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 1), poleMat);
      arm.position.set(px - nx * 4, 34, pz - nz * 4);
      arm.rotation.y = -angle;
      group.add(arm);

      const lamp = new THREE.Mesh(new THREE.BoxGeometry(5, 1.2, 3), lampMat);
      lamp.position.set(px - nx * 8, 33.4, pz - nz * 8);
      lamp.rotation.y = -angle;
      group.add(lamp);
    }
  }

  // Start/Finish Arch at checkpoint 0
  const startCp = track.checkpoints[0];
  if (startCp) {
    const checkTex = createCheckeredTexture();
    textures.push(checkTex);

    const lineMat = new THREE.MeshBasicMaterial({ map: checkTex });
    const lineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, track.roadWidth),
      lineMat
    );
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.position.set(startCp.x, 0.12, startCp.y);
    group.add(lineMesh);

    const archPillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.7,
      roughness: 0.3
    });
    const archGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 1.4
    });

    const halfSpan = track.roadWidth / 2 + 10;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(6, 46, 6), archPillarMat);
      pillar.position.set(startCp.x, 23, startCp.y + side * halfSpan);
      group.add(pillar);
    }

    const crossbar = new THREE.Mesh(
      new THREE.BoxGeometry(8, 10, halfSpan * 2 + 8),
      archPillarMat
    );
    crossbar.position.set(startCp.x, 45, startCp.y);
    group.add(crossbar);

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(9, 4, halfSpan * 2),
      archGlowMat
    );
    banner.position.set(startCp.x, 45, startCp.y);
    group.add(banner);
  }

  // Nitro boost pads on the highway
  const padCoreMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.3,
    transparent: true,
    opacity: 0.85
  });
  const padRingMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide
  });

  for (const pad of track.boostPads) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(pad.radius * 0.75, pad.radius * 0.75, 0.3, 24),
      padCoreMat
    );
    disc.position.set(pad.x, 0.2, pad.y);
    group.add(disc);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(pad.radius * 0.8, pad.radius, 28),
      padRingMat
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pad.x, 0.25, pad.y);
    group.add(ring);
    boostPadRings.push(ring);
  }

  // 3D Highway Obstacle Cones
  const coneBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  const coneBodyMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.25,
    roughness: 0.45
  });
  const coneStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.35
  });

  for (const obs of HIGHWAY_OBSTACLES) {
    const coneGroup = new THREE.Group();
    coneGroup.position.set(obs.x, 0, obs.y);

    const base = new THREE.Mesh(new THREE.BoxGeometry(16, 2, 16), coneBaseMat);
    base.position.y = 1;
    coneGroup.add(base);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(6.5, 18, 12), coneBodyMat);
    cone.position.y = 10;
    coneGroup.add(cone);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.7, 4.5, 12), coneStripeMat);
    stripe.position.y = 10;
    coneGroup.add(stripe);

    group.add(coneGroup);
  }

  // Distant low-poly skyline silhouettes around perimeter
  const skylineMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.9,
    metalness: 0.2
  });
  const windowStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const centerX = track.worldWidth / 2;
  const centerZ = track.worldHeight / 2;

  for (let i = 0; i < 24; i++) {
    const theta = (i / 24) * Math.PI * 2;
    const dist = 1250 + (i % 3) * 180;
    const bx = centerX + Math.cos(theta) * dist;
    const bz = centerZ + Math.sin(theta) * dist;
    const h = 140 + ((i * 67) % 240);
    const w = 70 + ((i * 31) % 60);

    const building = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), skylineMat);
    building.position.set(bx, h / 2, bz);
    group.add(building);

    if (i % 2 === 0) {
      const glow = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 6, w + 1), windowStripMat);
      glow.position.set(bx, h - 18, bz);
      group.add(glow);
    }
  }

  return {
    group,
    boostPadRings,
    update(timeSec: number) {
      const scale = 1 + Math.sin(timeSec * 5) * 0.1;
      for (const ring of boostPadRings) {
        ring.scale.set(scale, scale, 1);
      }
    },
    dispose() {
      for (const tex of textures) {
        tex.dispose();
      }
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
    }
  };
}
