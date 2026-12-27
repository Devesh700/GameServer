import * as Phaser from 'phaser';
import type { TrackConfig } from '@gamehub/shared';

export function renderApexCircuit(
  scene: Phaser.Scene,
  track: TrackConfig
): Phaser.GameObjects.Container[] {
  const { worldWidth, worldHeight, roadWidth, waypoints, checkpoints, boostPads } =
    track;

  // 1. Grass / Off-track background with mowed turf stripes
  const bg = scene.add.graphics();
  bg.fillStyle(0x132d19, 1);
  bg.fillRect(0, 0, worldWidth, worldHeight);

  bg.fillStyle(0x17361e, 1);
  const stripeWidth = 80;
  for (let x = 0; x < worldWidth; x += stripeWidth * 2) {
    bg.fillRect(x, 0, stripeWidth, worldHeight);
  }

  // Subtle boundary wall around the world
  bg.lineStyle(12, 0x334155, 1);
  bg.strokeRect(6, 6, worldWidth - 12, worldHeight - 12);
  bg.lineStyle(4, 0xef4444, 0.7);
  bg.strokeRect(14, 14, worldWidth - 28, worldHeight - 28);

  // 2. Road curb / shoulder
  const road = scene.add.graphics();
  const curbRadius = roadWidth / 2 + 12;
  const roadRadius = roadWidth / 2;

  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];

    road.lineStyle(roadWidth + 24, 0x475569, 1);
    road.beginPath();
    road.moveTo(a.x, a.y);
    road.lineTo(b.x, b.y);
    road.strokePath();

    road.fillStyle(0x475569, 1);
    road.fillCircle(a.x, a.y, curbRadius);
  }

  // Red/white racing curbs on corners
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    road.lineStyle(4, i % 2 === 0 ? 0xef4444 : 0xf8fafc, 0.75);
    road.strokeCircle(wp.x, wp.y, curbRadius - 3);
  }

  // 3. Main asphalt road surface
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];

    road.lineStyle(roadWidth, 0x1e293b, 1);
    road.beginPath();
    road.moveTo(a.x, a.y);
    road.lineTo(b.x, b.y);
    road.strokePath();

    road.fillStyle(0x1e293b, 1);
    road.fillCircle(a.x, a.y, roadRadius);
  }

  // 4. Center dashed lane markings
  const markings = scene.add.graphics();
  markings.lineStyle(3, 0x94a3b8, 0.45);
  const dashLen = 22;
  const gapLen = 20;

  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) continue;

    const ux = dx / dist;
    const uy = dy / dist;
    let pos = 0;
    while (pos < dist) {
      const end = Math.min(pos + dashLen, dist);
      markings.beginPath();
      markings.moveTo(a.x + ux * pos, a.y + uy * pos);
      markings.lineTo(a.x + ux * end, a.y + uy * end);
      markings.strokePath();
      pos += dashLen + gapLen;
    }
  }

  // 5. Checkpoints & Start/Finish line
  const cpGraphics = scene.add.graphics();
  checkpoints.forEach((cp, idx) => {
    if (idx === 0) {
      // Checkered start/finish line
      const cols = 2;
      const rows = 10;
      const cellW = Math.max(10, cp.width / cols);
      const cellH = cp.height / rows;
      const startX = cp.x - (cols * cellW) / 2;
      const startY = cp.y - cp.height / 2;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const isWhite = (r + c) % 2 === 0;
          cpGraphics.fillStyle(isWhite ? 0xf8fafc : 0x0f172a, 0.92);
          cpGraphics.fillRect(
            startX + c * cellW,
            startY + r * cellH,
            cellW,
            cellH
          );
        }
      }
      cpGraphics.lineStyle(2, 0x38bdf8, 0.8);
      cpGraphics.strokeRect(
        startX,
        startY,
        cols * cellW,
        cp.height
      );
    } else {
      // Subtle checkpoint gate indicator
      cpGraphics.fillStyle(0x38bdf8, 0.12);
      cpGraphics.fillRect(
        cp.x - cp.width / 2,
        cp.y - cp.height / 2,
        cp.width,
        cp.height
      );
      cpGraphics.lineStyle(2, 0x38bdf8, 0.35);
      cpGraphics.strokeRect(
        cp.x - cp.width / 2,
        cp.y - cp.height / 2,
        cp.width,
        cp.height
      );
    }
  });

  // 6. Boost Pads
  const padContainers: Phaser.GameObjects.Container[] = [];
  for (const pad of boostPads) {
    const container = scene.add.container(pad.x, pad.y);
    const g = scene.add.graphics();

    // Outer glow ring
    g.fillStyle(0x06b6d4, 0.22);
    g.fillCircle(0, 0, pad.radius);
    g.lineStyle(3, 0x22d3ee, 0.85);
    g.strokeCircle(0, 0, pad.radius - 2);

    // Inner chevrons
    g.lineStyle(3, 0xfef08a, 0.95);
    for (const offsetX of [-8, 4]) {
      g.beginPath();
      g.moveTo(offsetX - 6, -10);
      g.lineTo(offsetX + 4, 0);
      g.lineTo(offsetX - 6, 10);
      g.strokePath();
    }

    container.add(g);

    scene.tweens.add({
      targets: container,
      scaleX: 1.1,
      scaleY: 1.1,
      alpha: 0.78,
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    padContainers.push(container);
  }

  return padContainers;
}
