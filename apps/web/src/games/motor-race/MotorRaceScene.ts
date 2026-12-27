import * as Phaser from 'phaser';
import type { Room } from 'colyseus.js';
import {
  LAPS_TO_WIN,
  TRACKS,
  VEHICLE_PHYSICS,
  type PlayerInput,
  type RaceFinishedEvent,
  type RoomPhase,
  type Vec2,
  type VehicleStateSnapshot
} from '@gamehub/shared';
import type { TouchInputState } from '@/components/TouchControls';

export interface MotorRaceHudState {
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  speed: number;
  boostFuel: number;
  phase: RoomPhase;
  countdown: number;
  elapsedMs: number;
}

export interface MotorRaceCallbacks {
  onHudUpdate?: (hud: MotorRaceHudState) => void;
  onCountdown?: (countdown: number) => void;
  onRaceStart?: () => void;
  onLapCompleted?: (payload: {
    sessionId: string;
    lap: number;
    lapTimeMs: number;
  }) => void;
  onRaceFinished?: (event: RaceFinishedEvent) => void;
}

export interface MotorRaceSceneConfig {
  room: Room;
  touchInputRef?: { current: TouchInputState };
  callbacks?: MotorRaceCallbacks;
}

interface HighwayObstacle {
  x: number;
  y: number;
  radius: number;
}

/**
 * Matches HIGHWAY_OBSTACLES in apps/game-server/src/rooms/MotorRaceRoom.ts
 */
const HIGHWAY_OBSTACLES: HighwayObstacle[] = [
  { x: 580, y: 245, radius: 18 },
  { x: 1120, y: 275, radius: 18 },
  { x: 1405, y: 520, radius: 18 },
  { x: 1100, y: 1005, radius: 18 },
  { x: 560, y: 1035, radius: 18 },
  { x: 215, y: 740, radius: 18 }
];

interface RacerVisual {
  sessionId: string;
  container: Phaser.GameObjects.Container;
  bodyGroup: Phaser.GameObjects.Container;
  riderGroup: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  flameGlow: Phaser.GameObjects.Ellipse;
  nameTag: Phaser.GameObjects.Text;
  vehicleColor: string;
  isLocal: boolean;
  isBot: boolean;
  // Current rendered transform
  x: number;
  y: number;
  angle: number;
  speed: number;
  lean: number;
  boostFuel: number;
  isBoosting: boolean;
  // Authoritative server target
  targetX: number;
  targetY: number;
  targetAngle: number;
  targetSpeed: number;
  lap: number;
  checkpointIndex: number;
  finished: boolean;
  finishTimeMs: number;
}

interface NitroParticle {
  sprite: Phaser.GameObjects.Arc;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface KeyBindings {
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  w: Phaser.Input.Keyboard.Key;
  s: Phaser.Input.Keyboard.Key;
  a: Phaser.Input.Keyboard.Key;
  d: Phaser.Input.Keyboard.Key;
  space: Phaser.Input.Keyboard.Key;
}

const TRACK = TRACKS['motor-race'];
const PHYSICS = VEHICLE_PHYSICS['motor-race'];
const HUD_EMIT_INTERVAL_MS = 100;
const INPUT_SEND_INTERVAL_MS = 40;
const MIN_INPUT_INTERVAL_MS = 20;
const NITRO_POOL_SIZE = 72;

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(from: number, to: number, t: number): number {
  const diff = normalizeAngle(to - from);
  return normalizeAngle(from + diff * t);
}

function parseHexColor(hex: string, fallback = 0xf97316): number {
  const cleaned = hex.replace('#', '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function pointToSegmentDistSq(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const px = p.x - a.x;
    const py = p.y - a.y;
    return px * px + py * py;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const distX = p.x - projX;
  const distY = p.y - projY;
  return distX * distX + distY * distY;
}

function isPointOnTrack(x: number, y: number): boolean {
  const waypoints = TRACK.waypoints;
  if (waypoints.length < 2) return true;
  const halfRoadSq = (TRACK.roadWidth / 2) * (TRACK.roadWidth / 2);
  const pos = { x, y };
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    if (pointToSegmentDistSq(pos, a, b) <= halfRoadSq) {
      return true;
    }
  }
  return false;
}

export class MotorRaceScene extends Phaser.Scene {
  private readonly room: Room;
  private readonly touchInputRef?: { current: TouchInputState };
  private readonly callbacks?: MotorRaceCallbacks;

  private racers = new Map<string, RacerVisual>();
  private nitroPool: NitroParticle[] = [];
  private boostPadRings: Phaser.GameObjects.Arc[] = [];
  private keys: KeyBindings | null = null;
  private centerBanner: Phaser.GameObjects.Text | null = null;

  private phase: RoomPhase = 'waiting';
  private countdown = 0;
  private elapsedMs = 0;

  private inputSeq = 0;
  private lastInputSentAt = 0;
  private lastSentSignature = '';
  private lastHudEmitAt = 0;
  private lastObstacleHitAt = 0;
  private boostPadFlashUntil = 0;
  private nitroSpawnAccum = 0;

  private unsubscribeCallbacks: Array<() => void> = [];

  constructor(config: MotorRaceSceneConfig) {
    super({ key: 'MotorRaceScene' });
    this.room = config.room;
    this.touchInputRef = config.touchInputRef;
    this.callbacks = config.callbacks;
  }

  create(): void {
    this.cameras.main.setBounds(0, 0, TRACK.worldWidth, TRACK.worldHeight);
    this.cameras.main.setBackgroundColor('#090d16');

    this.drawTrackEnvironment();
    this.initNitroPool();
    this.initKeyboard();
    this.initCenterBanner();
    this.bindRoomEvents();

    // Sync any vehicles already present in room.state on mount
    this.syncFromRoomState(
      (this.room.state as unknown as Record<string, unknown>) ?? {}
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup());
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;
    const input = this.readCurrentInput();

    if (this.phase === 'racing') {
      this.sendInputIfNeeded(time, input);
    }

    this.pulseBoostPads(time);
    this.updateRacers(dt, time, input);
    this.updateNitroParticles(dt);
    this.updateCamera();
    this.emitHudIfNeeded(time);
  }

  private drawTrackEnvironment(): void {
    const g = this.add.graphics();
    g.setDepth(0);

    // Subtle highway desert/night ground grid
    g.fillStyle(0x0b1120, 1);
    g.fillRect(0, 0, TRACK.worldWidth, TRACK.worldHeight);

    g.lineStyle(1, 0x162033, 0.7);
    for (let x = 0; x <= TRACK.worldWidth; x += 75) {
      g.lineBetween(x, 0, x, TRACK.worldHeight);
    }
    for (let y = 0; y <= TRACK.worldHeight; y += 75) {
      g.lineBetween(0, y, TRACK.worldWidth, y);
    }

    const pts = TRACK.waypoints;

    // Outer shoulder / barrier glow
    g.lineStyle(TRACK.roadWidth + 28, 0xf97316, 0.18);
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    g.strokePath();

    // Asphalt curb border
    g.lineStyle(TRACK.roadWidth + 14, 0x334155, 1);
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    g.strokePath();

    // Main highway asphalt surface
    g.lineStyle(TRACK.roadWidth, 0x1e293b, 1);
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    g.strokePath();

    // Inner expressway lane lines (dashed amber/white)
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      this.drawDashedLine(g, a.x, a.y, b.x, b.y, 26, 20, 0xf59e0b, 0.55, 3);
    }

    // Checkpoints (subtle gate markers; checkpoint 0 is Start/Finish)
    for (const cp of TRACK.checkpoints) {
      if (cp.id === 0) {
        this.drawStartFinishLine(g, cp.x, cp.y, cp.height);
      } else {
        g.lineStyle(3, 0x38bdf8, 0.25);
        g.strokeRect(
          cp.x - cp.width / 2,
          cp.y - cp.height / 2,
          cp.width,
          cp.height
        );
      }
    }

    // Nitro boost pads
    for (const pad of TRACK.boostPads) {
      const outer = this.add.circle(pad.x, pad.y, pad.radius, 0x06b6d4, 0.18);
      outer.setStrokeStyle(3, 0x22d3ee, 0.9);
      outer.setDepth(2);
      this.boostPadRings.push(outer);

      const padGfx = this.add.graphics();
      padGfx.setDepth(2);
      padGfx.fillStyle(0x22d3ee, 0.85);
      // Draw double chevron pointing along track flow
      padGfx.fillTriangle(
        pad.x - 8,
        pad.y - 10,
        pad.x + 10,
        pad.y,
        pad.x - 8,
        pad.y + 10
      );
    }

    // Highway obstacle cones
    for (const obs of HIGHWAY_OBSTACLES) {
      const coneGfx = this.add.graphics();
      coneGfx.setDepth(3);
      // Caution zone ring
      coneGfx.lineStyle(2, 0xef4444, 0.35);
      coneGfx.strokeCircle(obs.x, obs.y, obs.radius + 3);
      // Cone base
      coneGfx.fillStyle(0xea580c, 1);
      coneGfx.fillCircle(obs.x, obs.y, 11);
      // White reflective stripe
      coneGfx.fillStyle(0xf8fafc, 1);
      coneGfx.fillCircle(obs.x, obs.y, 6.5);
      // Cone tip
      coneGfx.fillStyle(0xf97316, 1);
      coneGfx.fillCircle(obs.x, obs.y, 3.5);
    }
  }

  private drawDashedLine(
    g: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dashLen: number,
    gapLen: number,
    color: number,
    alpha: number,
    width: number
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0) return;

    const ux = dx / dist;
    const uy = dy / dist;
    g.lineStyle(width, color, alpha);

    let traveled = 0;
    while (traveled < dist) {
      const segEnd = Math.min(dist, traveled + dashLen);
      g.lineBetween(
        x1 + ux * traveled,
        y1 + uy * traveled,
        x1 + ux * segEnd,
        y1 + uy * segEnd
      );
      traveled += dashLen + gapLen;
    }
  }

  private drawStartFinishLine(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    height: number
  ): void {
    const cols = 2;
    const rows = 12;
    const cellW = 12;
    const cellH = height / rows;
    const startX = cx - (cols * cellW) / 2;
    const startY = cy - height / 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isWhite = (r + c) % 2 === 0;
        g.fillStyle(isWhite ? 0xf8fafc : 0x0f172a, 0.95);
        g.fillRect(startX + c * cellW, startY + r * cellH, cellW, cellH);
      }
    }
  }

  private initNitroPool(): void {
    for (let i = 0; i < NITRO_POOL_SIZE; i++) {
      const sprite = this.add.circle(0, 0, 5, 0x38bdf8, 0);
      sprite.setDepth(8);
      sprite.setVisible(false);
      this.nitroPool.push({
        sprite,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.25,
        active: false
      });
    }
  }

  private spawnNitroParticle(x: number, y: number, angle: number, boosted: boolean): void {
    const slot = this.nitroPool.find((p) => !p.active);
    if (!slot) return;

    const spread = (Math.random() - 0.5) * 0.45;
    const exhaustAngle = angle + Math.PI + spread;
    const speed = boosted ? 120 + Math.random() * 80 : 60 + Math.random() * 40;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = boosted ? 0.28 : 0.18;
    slot.vx = Math.cos(exhaustAngle) * speed;
    slot.vy = Math.sin(exhaustAngle) * speed;
    slot.sprite.setPosition(x, y);
    slot.sprite.setRadius(boosted ? 6 : 4);
    slot.sprite.setFillStyle(
      Math.random() > 0.4 ? 0x22d3ee : 0xf97316,
      0.95
    );
    slot.sprite.setAlpha(0.95);
    slot.sprite.setVisible(true);
  }

  private updateNitroParticles(dt: number): void {
    for (const p of this.nitroPool) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.sprite.setVisible(false);
        continue;
      }
      const progress = p.life / p.maxLife;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.setAlpha(1 - progress);
      p.sprite.setScale(1 - progress * 0.6);
    }
  }

  private pulseBoostPads(time: number): void {
    const pulse = 1 + Math.sin(time * 0.006) * 0.1;
    for (const ring of this.boostPadRings) {
      ring.setScale(pulse);
    }
  }

  private initKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    this.keys = {
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    };
  }

  private initCenterBanner(): void {
    const cam = this.cameras.main;
    this.centerBanner = this.add
      .text(cam.width / 2, cam.height * 0.28, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#020617',
        strokeThickness: 8
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(50)
      .setVisible(false);
  }

  private showBanner(text: string, color = '#f8fafc', autoHideMs = 0): void {
    if (!this.centerBanner) return;
    const cam = this.cameras.main;
    this.centerBanner.setPosition(cam.width / 2, cam.height * 0.28);
    this.centerBanner.setColor(color);
    this.centerBanner.setText(text);
    this.centerBanner.setVisible(true);

    if (autoHideMs > 0) {
      this.time.delayedCall(autoHideMs, () => {
        if (this.centerBanner && this.centerBanner.text === text) {
          this.centerBanner.setVisible(false);
        }
      });
    }
  }

  private bindRoomEvents(): void {
    const onStateChange = (state: Record<string, unknown>) => {
      this.syncFromRoomState(state);
    };

    const onCountdown = (payload: { countdown?: number }) => {
      const value = Number(payload?.countdown ?? 0);
      this.countdown = value;
      this.showBanner(value > 0 ? String(value) : 'GO!', '#fb923c');
      this.callbacks?.onCountdown?.(value);
    };

    const onRaceStart = () => {
      this.phase = 'racing';
      this.showBanner('GO!', '#22d3ee', 900);
      this.callbacks?.onRaceStart?.();
    };

    const onLapCompleted = (payload: {
      sessionId: string;
      lap: number;
      lapTimeMs: number;
    }) => {
      this.callbacks?.onLapCompleted?.(payload);
      if (payload.sessionId === this.room.sessionId && payload.lap < LAPS_TO_WIN) {
        this.showBanner(`LAP ${payload.lap + 1}/${LAPS_TO_WIN}`, '#38bdf8', 1100);
      }
    };

    const onRaceFinished = (event: RaceFinishedEvent) => {
      this.phase = 'finished';
      this.showBanner('FINISH!', '#10b981', 2500);
      this.callbacks?.onRaceFinished?.(event);
    };

    this.room.onStateChange(onStateChange);
    const offCountdown = this.room.onMessage('countdown', onCountdown);
    const offStart = this.room.onMessage('race_start', onRaceStart);
    const offLap = this.room.onMessage('lap_completed', onLapCompleted);
    const offFinish = this.room.onMessage('race_finished', onRaceFinished);

    this.unsubscribeCallbacks.push(offCountdown, offStart, offLap, offFinish);
  }

  private syncFromRoomState(state: Record<string, unknown>): void {
    if (typeof state.phase === 'string') {
      this.phase = state.phase as RoomPhase;
      if (this.phase === 'waiting' && this.centerBanner) {
        this.centerBanner.setVisible(false);
      }
    }
    if (typeof state.countdown === 'number') {
      this.countdown = state.countdown;
    }
    if (typeof state.elapsedMs === 'number') {
      this.elapsedMs = state.elapsedMs;
    }

    const vehicles = state.vehicles as
      | Map<string, VehicleStateSnapshot>
      | undefined;
    if (!vehicles || typeof vehicles.forEach !== 'function') return;

    const seenIds = new Set<string>();

    vehicles.forEach((snap, id) => {
      seenIds.add(id);
      let visual = this.racers.get(id);
      if (!visual) {
        visual = this.createMotorcycleVisual(id, snap);
        this.racers.set(id, visual);
      }

      visual.targetX = Number(snap.x ?? visual.targetX);
      visual.targetY = Number(snap.y ?? visual.targetY);
      visual.targetAngle = Number(snap.angle ?? visual.targetAngle);
      visual.targetSpeed = Number(snap.speed ?? visual.targetSpeed);
      visual.lap = Number(snap.lap ?? visual.lap);
      visual.checkpointIndex = Number(snap.checkpointIndex ?? visual.checkpointIndex);
      visual.boostFuel = Number(snap.boostFuel ?? visual.boostFuel);
      visual.finished = Boolean(snap.finished);
      visual.finishTimeMs = Number(snap.finishTimeMs ?? 0);

      // Reconcile local prediction gently against authoritative state
      if (visual.isLocal) {
        if (this.phase !== 'racing' || visual.finished) {
          visual.x = visual.targetX;
          visual.y = visual.targetY;
          visual.angle = visual.targetAngle;
          visual.speed = visual.targetSpeed;
        } else {
          const err = Math.hypot(
            visual.targetX - visual.x,
            visual.targetY - visual.y
          );
          if (err > 85) {
            visual.x = visual.targetX;
            visual.y = visual.targetY;
            visual.angle = visual.targetAngle;
            visual.speed = visual.targetSpeed;
          } else {
            visual.x = Phaser.Math.Linear(visual.x, visual.targetX, 0.18);
            visual.y = Phaser.Math.Linear(visual.y, visual.targetY, 0.18);
            visual.angle = lerpAngle(visual.angle, visual.targetAngle, 0.2);
            visual.speed = Phaser.Math.Linear(visual.speed, visual.targetSpeed, 0.25);
          }
        }
      }
    });

    // Remove disconnected racers
    for (const [id, visual] of this.racers.entries()) {
      if (!seenIds.has(id)) {
        visual.container.destroy();
        visual.nameTag.destroy();
        this.racers.delete(id);
      }
    }
  }

  private createMotorcycleVisual(
    sessionId: string,
    snap: VehicleStateSnapshot
  ): RacerVisual {
    const isLocal = sessionId === this.room.sessionId;
    const colorHex = snap.vehicleColor || '#f97316';
    const colorInt = parseHexColor(colorHex);

    const container = this.add.container(snap.x, snap.y);
    container.setDepth(isLocal ? 15 : 12);

    const shadow = this.add.ellipse(0, 4, 34, 14, 0x000000, 0.45);
    container.add(shadow);

    const flameGlow = this.add.ellipse(-20, 0, 14, 8, 0x22d3ee, 0.85);
    flameGlow.setVisible(false);
    container.add(flameGlow);

    const bodyGroup = this.add.container(0, 0);
    const bikeGfx = this.add.graphics();

    // Rear & front tires
    bikeGfx.fillStyle(0x0f172a, 1);
    bikeGfx.fillRoundedRect(-17, -4, 9, 8, 2);
    bikeGfx.fillRoundedRect(9, -3.5, 9, 7, 2);

    // Exhaust pipes
    bikeGfx.fillStyle(0x94a3b8, 1);
    bikeGfx.fillRect(-16, -6, 7, 2);
    bikeGfx.fillRect(-16, 4, 7, 2);

    // Sportbike fairing & tank
    bikeGfx.fillStyle(colorInt, 1);
    bikeGfx.fillRoundedRect(-12, -5.5, 24, 11, 4);

    // Windscreen
    bikeGfx.fillStyle(0x38bdf8, 0.75);
    bikeGfx.fillRoundedRect(5, -3.5, 5, 7, 2);

    // Handlebars
    bikeGfx.lineStyle(2.5, 0xe2e8f0, 1);
    bikeGfx.lineBetween(7, -8, 7, 8);

    // Headlight & tail light
    bikeGfx.fillStyle(0xfef08a, 1);
    bikeGfx.fillCircle(15, 0, 2.2);
    bikeGfx.fillStyle(0xef4444, 1);
    bikeGfx.fillRect(-13, -2, 2, 4);

    bodyGroup.add(bikeGfx);
    container.add(bodyGroup);

    // Rider group (shifts laterally during lean)
    const riderGroup = this.add.container(-2, 0);
    const riderGfx = this.add.graphics();
    riderGfx.fillStyle(0x1e293b, 1);
    riderGfx.fillRoundedRect(-5, -5.5, 9, 11, 3);
    // Helmet
    riderGfx.fillStyle(isLocal ? 0xf8fafc : colorInt, 1);
    riderGfx.fillCircle(1, 0, 4.5);
    // Visor
    riderGfx.fillStyle(0x020617, 1);
    riderGfx.fillRect(3, -2.5, 2.5, 5);
    riderGroup.add(riderGfx);
    container.add(riderGroup);

    const nameTag = this.add
      .text(snap.x, snap.y - 24, isLocal ? `${snap.displayName} (YOU)` : snap.displayName, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: isLocal ? 'bold' : 'normal',
        color: isLocal ? '#38bdf8' : '#cbd5e1',
        backgroundColor: '#020617aa',
        padding: { x: 5, y: 2 }
      })
      .setOrigin(0.5)
      .setDepth(20);

    return {
      sessionId,
      container,
      bodyGroup,
      riderGroup,
      shadow,
      flameGlow,
      nameTag,
      vehicleColor: colorHex,
      isLocal,
      isBot: Boolean(snap.isBot),
      x: snap.x,
      y: snap.y,
      angle: snap.angle,
      speed: snap.speed,
      lean: 0,
      boostFuel: snap.boostFuel ?? 100,
      isBoosting: false,
      targetX: snap.x,
      targetY: snap.y,
      targetAngle: snap.angle,
      targetSpeed: snap.speed,
      lap: snap.lap ?? 1,
      checkpointIndex: snap.checkpointIndex ?? 0,
      finished: Boolean(snap.finished),
      finishTimeMs: snap.finishTimeMs ?? 0
    };
  }

  private readCurrentInput(): Omit<PlayerInput, 'seq'> {
    const k = this.keys;
    const touch = this.touchInputRef?.current;

    const keyThrottle = Boolean(k && (k.up.isDown || k.w.isDown));
    const keyBrake = Boolean(k && (k.down.isDown || k.s.isDown));
    const keyLeft = Boolean(k && (k.left.isDown || k.a.isDown));
    const keyRight = Boolean(k && (k.right.isDown || k.d.isDown));
    const keyBoost = Boolean(k && k.space.isDown);

    let steer: -1 | 0 | 1 = 0;
    if (keyLeft && !keyRight) steer = -1;
    else if (keyRight && !keyLeft) steer = 1;
    else if (touch && touch.steer !== 0) steer = touch.steer;

    return {
      throttle: keyThrottle || Boolean(touch?.throttle),
      brake: keyBrake || Boolean(touch?.brake),
      steer,
      boost: keyBoost || Boolean(touch?.boost)
    };
  }

  private sendInputIfNeeded(
    time: number,
    input: Omit<PlayerInput, 'seq'>
  ): void {
    const signature = `${input.throttle ? 1 : 0}${input.brake ? 1 : 0}${input.steer}${input.boost ? 1 : 0}`;
    const changed = signature !== this.lastSentSignature;
    const elapsed = time - this.lastInputSentAt;

    if (elapsed < MIN_INPUT_INTERVAL_MS) return;
    if (!changed && elapsed < INPUT_SEND_INTERVAL_MS) return;

    this.lastInputSentAt = time;
    this.lastSentSignature = signature;
    this.inputSeq += 1;

    const packet: PlayerInput = {
      seq: this.inputSeq,
      ...input
    };
    this.room.send('input', packet);
  }

  private updateRacers(
    dt: number,
    time: number,
    localInput: Omit<PlayerInput, 'seq'>
  ): void {
    this.nitroSpawnAccum += dt;
    const shouldSpawnParticle = this.nitroSpawnAccum >= 0.025;
    if (shouldSpawnParticle) {
      this.nitroSpawnAccum = 0;
    }

    for (const racer of this.racers.values()) {
      let targetLean = 0;

      if (racer.isLocal && this.phase === 'racing' && !racer.finished) {
        this.stepLocalPrediction(racer, localInput, dt, time);
        targetLean =
          Math.abs(racer.speed) > 40 ? localInput.steer : 0;
        racer.isBoosting =
          (localInput.boost && localInput.throttle && racer.boostFuel > 0) ||
          time < this.boostPadFlashUntil;
      } else {
        const prevAngle = racer.angle;
        racer.x = Phaser.Math.Linear(racer.x, racer.targetX, Math.min(1, dt * 14));
        racer.y = Phaser.Math.Linear(racer.y, racer.targetY, Math.min(1, dt * 14));
        racer.angle = lerpAngle(racer.angle, racer.targetAngle, Math.min(1, dt * 14));
        racer.speed = Phaser.Math.Linear(racer.speed, racer.targetSpeed, Math.min(1, dt * 12));

        const angularDelta = normalizeAngle(racer.targetAngle - prevAngle);
        targetLean = Phaser.Math.Clamp(angularDelta * 10, -1, 1);
        racer.isBoosting = racer.speed > PHYSICS.maxSpeed * 1.05;
      }

      // Smooth motorcycle lean animation (body compression + lateral rider shift)
      racer.lean = Phaser.Math.Linear(racer.lean, targetLean, Math.min(1, dt * 12));
      const absLean = Math.abs(racer.lean);
      racer.bodyGroup.setScale(1, 1 - absLean * 0.24);
      racer.riderGroup.setPosition(-2, racer.lean * 4.5);
      racer.shadow.setPosition(0, 4 + absLean * 2);

      racer.container.setPosition(racer.x, racer.y);
      racer.container.setRotation(racer.angle);
      racer.nameTag.setPosition(racer.x, racer.y - 26);

      racer.flameGlow.setVisible(racer.isBoosting);
      if (racer.isBoosting) {
        racer.flameGlow.setScale(0.9 + Math.random() * 0.45, 0.8 + Math.random() * 0.3);
        if (shouldSpawnParticle) {
          const exhaustX = racer.x - Math.cos(racer.angle) * 18;
          const exhaustY = racer.y - Math.sin(racer.angle) * 18;
          this.spawnNitroParticle(exhaustX, exhaustY, racer.angle, true);
        }
      }
    }
  }

  private stepLocalPrediction(
    racer: RacerVisual,
    input: Omit<PlayerInput, 'seq'>,
    dt: number,
    time: number
  ): void {
    const onTrack = isPointOnTrack(racer.x, racer.y);
    const surfaceMult = onTrack ? 1 : PHYSICS.offTrackMultiplier;

    const isBoosting = input.boost && input.throttle && racer.boostFuel > 0;
    if (isBoosting) {
      racer.boostFuel = Math.max(0, racer.boostFuel - PHYSICS.boostDrainPerSec * dt);
    } else {
      racer.boostFuel = Math.min(100, racer.boostFuel + PHYSICS.boostRegenPerSec * dt);
    }

    const boostMult = isBoosting ? PHYSICS.boostMultiplier : 1;
    const effectiveMaxSpeed = PHYSICS.maxSpeed * surfaceMult * boostMult;

    if (input.throttle) {
      racer.speed += PHYSICS.acceleration * boostMult * dt;
    } else if (input.brake) {
      if (racer.speed > 0) {
        racer.speed -= PHYSICS.brakeDeceleration * dt;
      } else {
        racer.speed -= PHYSICS.acceleration * 0.6 * dt;
      }
    } else {
      if (racer.speed > 0) {
        racer.speed = Math.max(0, racer.speed - PHYSICS.friction * dt);
      } else if (racer.speed < 0) {
        racer.speed = Math.min(0, racer.speed + PHYSICS.friction * dt);
      }
    }

    if (!onTrack && racer.speed > effectiveMaxSpeed) {
      racer.speed = Math.max(
        effectiveMaxSpeed,
        racer.speed - PHYSICS.friction * 2.2 * dt
      );
    }

    racer.speed = Math.max(
      -PHYSICS.reverseMaxSpeed,
      Math.min(effectiveMaxSpeed, racer.speed)
    );

    const speedRatio = Math.min(1, Math.abs(racer.speed) / 90);
    const turnDir = racer.speed >= 0 ? 1 : -1;
    racer.angle = normalizeAngle(
      racer.angle + input.steer * PHYSICS.turnRateRad * speedRatio * turnDir * dt
    );

    racer.x = Phaser.Math.Clamp(
      racer.x + Math.cos(racer.angle) * racer.speed * dt,
      24,
      TRACK.worldWidth - 24
    );
    racer.y = Phaser.Math.Clamp(
      racer.y + Math.sin(racer.angle) * racer.speed * dt,
      24,
      TRACK.worldHeight - 24
    );

    // Local prediction for nitro pads
    const vehicleRadius = 14;
    for (const pad of TRACK.boostPads) {
      const dx = racer.x - pad.x;
      const dy = racer.y - pad.y;
      const hitR = pad.radius + vehicleRadius;
      if (dx * dx + dy * dy <= hitR * hitR) {
        racer.boostFuel = Math.min(100, racer.boostFuel + 45);
        racer.speed = Math.max(racer.speed, PHYSICS.maxSpeed * PHYSICS.boostMultiplier);
        this.boostPadFlashUntil = time + 650;
        break;
      }
    }

    // Local prediction for highway obstacle cones
    if (time - this.lastObstacleHitAt >= 1200) {
      for (const obs of HIGHWAY_OBSTACLES) {
        const dx = racer.x - obs.x;
        const dy = racer.y - obs.y;
        const hitR = obs.radius + vehicleRadius;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.lastObstacleHitAt = time;
          racer.speed *= 0.55;
          this.cameras.main.shake(120, 0.004);
          break;
        }
      }
    }
  }

  private updateCamera(): void {
    const local = this.racers.get(this.room.sessionId);
    if (!local) return;

    const cam = this.cameras.main;
    const lookAhead = Math.min(70, Math.abs(local.speed) * 0.14);
    const targetX = local.x + Math.cos(local.angle) * lookAhead - cam.width / 2;
    const targetY = local.y + Math.sin(local.angle) * lookAhead - cam.height / 2;

    const clampedX = Phaser.Math.Clamp(
      targetX,
      0,
      Math.max(0, TRACK.worldWidth - cam.width)
    );
    const clampedY = Phaser.Math.Clamp(
      targetY,
      0,
      Math.max(0, TRACK.worldHeight - cam.height)
    );

    cam.scrollX = Phaser.Math.Linear(cam.scrollX, clampedX, 0.15);
    cam.scrollY = Phaser.Math.Linear(cam.scrollY, clampedY, 0.15);
  }

  private computeLocalPosition(): number {
    const list = Array.from(this.racers.values());
    list.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.lap !== b.lap) return b.lap - a.lap;
      if (a.checkpointIndex !== b.checkpointIndex) {
        return b.checkpointIndex - a.checkpointIndex;
      }
      const nextCp =
        TRACK.checkpoints[a.checkpointIndex % TRACK.checkpoints.length];
      if (!nextCp) return 0;
      const distA = Math.hypot(a.x - nextCp.x, a.y - nextCp.y);
      const distB = Math.hypot(b.x - nextCp.x, b.y - nextCp.y);
      return distA - distB;
    });

    const idx = list.findIndex((r) => r.isLocal);
    return idx >= 0 ? idx + 1 : 1;
  }

  private emitHudIfNeeded(time: number): void {
    if (!this.callbacks?.onHudUpdate) return;
    if (time - this.lastHudEmitAt < HUD_EMIT_INTERVAL_MS) return;
    this.lastHudEmitAt = time;

    const local = this.racers.get(this.room.sessionId);
    this.callbacks.onHudUpdate({
      lap: local?.lap ?? 1,
      totalLaps: LAPS_TO_WIN,
      position: this.computeLocalPosition(),
      totalRacers: Math.max(1, this.racers.size),
      speed: Math.round(Math.abs(local?.speed ?? 0)),
      boostFuel: Math.round(local?.boostFuel ?? 100),
      phase: this.phase,
      countdown: this.countdown,
      elapsedMs: this.elapsedMs
    });
  }

  private cleanup(): void {
    for (const unsub of this.unsubscribeCallbacks) {
      if (typeof unsub === 'function') {
        unsub();
      }
    }
    this.unsubscribeCallbacks = [];
    this.racers.clear();
    this.nitroPool = [];
    this.boostPadRings = [];
  }
}
