import * as Phaser from 'phaser';
import type { Room } from 'colyseus.js';
import {
  LAPS_TO_WIN,
  TRACKS,
  VEHICLE_PHYSICS,
  type PlayerInput,
  type RaceFinishedEvent,
  type RoomPhase,
  type Vec2
} from '@gamehub/shared';
import { renderApexCircuit } from './trackRenderer';
import type {
  CarRaceCallbacks,
  CarRaceHudState,
  ServerVehicleSnapshot,
  TouchInputState
} from './types';

export interface CarRaceInitData {
  room: Room;
  touchInputRef?: { current: TouchInputState };
  callbacks?: CarRaceCallbacks;
}

interface VehicleVisual {
  container: Phaser.GameObjects.Container;
  flame: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  isLocal: boolean;
  color: string;
  renderX: number;
  renderY: number;
  renderAngle: number;
}

interface LocalPredictionState {
  initialized: boolean;
  x: number;
  y: number;
  angle: number;
  speed: number;
  boostFuel: number;
  isBoosting: boolean;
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
  shift: Phaser.Input.Keyboard.Key;
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * t);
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
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq)
  );
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const distX = p.x - projX;
  const distY = p.y - projY;
  return distX * distX + distY * distY;
}

function parseHexColor(hex: string, fallback = 0x3b82f6): number {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return Number.parseInt(hex.slice(1), 16);
}

export class CarRaceScene extends Phaser.Scene {
  private readonly track = TRACKS['car-race'];
  private readonly physicsCfg = VEHICLE_PHYSICS['car-race'];

  private room!: Room;
  private touchInputRef?: { current: TouchInputState };
  private callbacks?: CarRaceCallbacks;

  private keys: KeyBindings | null = null;
  private isDestroyed = false;

  private phase: RoomPhase = 'waiting';
  private countdown = 0;

  private serverVehicles = new Map<string, ServerVehicleSnapshot>();
  private visuals = new Map<string, VehicleVisual>();
  private localPred: LocalPredictionState = {
    initialized: false,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0,
    boostFuel: 100,
    isBoosting: false
  };

  private inputSeq = 0;
  private lastSentInputAt = 0;
  private lastSentInputKey = '';

  private lastHudEmitAt = 0;
  private lastHudSignature = '';

  private unsubHandlers: Array<() => void> = [];

  constructor() {
    super({ key: 'CarRaceScene' });
  }

  create(): void {
    const initData = this.registry.get('carRaceInit') as
      | CarRaceInitData
      | undefined;
    if (!initData) {
      return;
    }

    this.room = initData.room;
    this.touchInputRef = initData.touchInputRef;
    this.callbacks = initData.callbacks;
    this.isDestroyed = false;

    // Render Apex Circuit track
    renderApexCircuit(this, this.track);

    // Camera bounds
    this.cameras.main.setBounds(
      0,
      0,
      this.track.worldWidth,
      this.track.worldHeight
    );
    this.cameras.main.centerOn(
      this.track.spawnPoints[0].x,
      this.track.spawnPoints[0].y
    );

    // Setup keyboard bindings
    if (this.input.keyboard) {
      this.keys = {
        up: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
        down: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
        left: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
        right: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
        w: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        s: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        a: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        d: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        space: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
        shift: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT)
      };
    }

    this.bindRoomEvents();

    // Sync initial state if already populated
    if (this.room.state) {
      this.syncFromRoomState(this.room.state as Record<string, unknown>);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup());
  }

  private bindRoomEvents(): void {
    const unsubState = this.room.onStateChange((state: unknown) => {
      if (this.isDestroyed || typeof state !== 'object' || state === null) {
        return;
      }
      this.syncFromRoomState(state as Record<string, unknown>);
    });
    if (typeof unsubState === 'function') {
      this.unsubHandlers.push(unsubState);
    }

    const unsubCountdown = this.room.onMessage(
      'countdown',
      (payload: { countdown?: number }) => {
        if (this.isDestroyed) return;
        const val = Number(payload?.countdown ?? 0);
        this.countdown = val;
        this.callbacks?.onCountdown?.(val);
        this.emitHud(true);
      }
    );
    if (typeof unsubCountdown === 'function') {
      this.unsubHandlers.push(unsubCountdown);
    }

    const unsubStart = this.room.onMessage('race_start', () => {
      if (this.isDestroyed) return;
      this.countdown = 0;
      this.callbacks?.onRaceStart?.();
      this.emitHud(true);
    });
    if (typeof unsubStart === 'function') {
      this.unsubHandlers.push(unsubStart);
    }

    const unsubLap = this.room.onMessage(
      'lap_completed',
      (payload: { sessionId: string; lap: number; lapTimeMs: number }) => {
        if (this.isDestroyed) return;
        this.callbacks?.onLapCompleted?.(payload);
        this.emitHud(true);
      }
    );
    if (typeof unsubLap === 'function') {
      this.unsubHandlers.push(unsubLap);
    }

    const unsubFinish = this.room.onMessage(
      'race_finished',
      (payload: RaceFinishedEvent) => {
        if (this.isDestroyed) return;
        this.callbacks?.onRaceFinished?.(payload);
        this.emitHud(true);
      }
    );
    if (typeof unsubFinish === 'function') {
      this.unsubHandlers.push(unsubFinish);
    }
  }

  private syncFromRoomState(state: Record<string, unknown>): void {
    const nextPhase = (state.phase as RoomPhase | undefined) ?? 'waiting';
    const prevPhase = this.phase;
    this.phase = nextPhase;

    if (typeof state.countdown === 'number') {
      this.countdown = state.countdown;
    }

    const vehiclesMap = state.vehicles as
      | Map<string, Record<string, unknown>>
      | undefined;
    if (!vehiclesMap || typeof vehiclesMap.forEach !== 'function') {
      return;
    }

    const seenIds = new Set<string>();

    vehiclesMap.forEach((raw, id) => {
      seenIds.add(id);
      const snap: ServerVehicleSnapshot = {
        sessionId: String(raw.sessionId ?? id),
        displayName: String(raw.displayName ?? 'Racer'),
        x: Number(raw.x ?? 0),
        y: Number(raw.y ?? 0),
        angle: Number(raw.angle ?? 0),
        speed: Number(raw.speed ?? 0),
        lap: Number(raw.lap ?? 1),
        checkpointIndex: Number(raw.checkpointIndex ?? 0),
        boostFuel: Number(raw.boostFuel ?? 100),
        isBot: Boolean(raw.isBot),
        isReady: Boolean(raw.isReady),
        finished: Boolean(raw.finished),
        finishTimeMs: Number(raw.finishTimeMs ?? 0),
        vehicleColor: String(raw.vehicleColor ?? '#3b82f6'),
        lastProcessedSeq: Number(raw.lastProcessedSeq ?? 0)
      };

      this.serverVehicles.set(id, snap);

      if (!this.visuals.has(id)) {
        this.createVehicleVisual(snap);
      }

      if (id === this.room.sessionId) {
        const phaseReset =
          (prevPhase === 'finished' || prevPhase === 'racing') &&
          (nextPhase === 'waiting' || nextPhase === 'countdown');
        if (!this.localPred.initialized || phaseReset) {
          this.localPred.initialized = true;
          this.localPred.x = snap.x;
          this.localPred.y = snap.y;
          this.localPred.angle = snap.angle;
          this.localPred.speed = snap.speed;
          this.localPred.boostFuel = snap.boostFuel;
          this.localPred.isBoosting = false;
        }
      }
    });

    // Remove visuals for disconnected vehicles
    for (const [id, visual] of this.visuals.entries()) {
      if (!seenIds.has(id)) {
        visual.container.destroy();
        visual.label.destroy();
        this.visuals.delete(id);
        this.serverVehicles.delete(id);
      }
    }
  }

  private createVehicleVisual(snap: ServerVehicleSnapshot): void {
    const isLocal = snap.sessionId === this.room.sessionId;
    const bodyColor = parseHexColor(snap.vehicleColor);

    const container = this.add.container(snap.x, snap.y);
    container.setDepth(isLocal ? 12 : 10);

    // Drop shadow
    const shadow = this.add.graphics();
    shadow.fillStyle(0x000000, 0.35);
    shadow.fillRoundedRect(-18, -10, 40, 24, 6);
    container.add(shadow);

    // Boost flame (behind car)
    const flame = this.add.graphics();
    flame.fillStyle(0xf97316, 0.9);
    flame.fillTriangle(-18, -5, -18, 5, -34, 0);
    flame.fillStyle(0xfef08a, 0.95);
    flame.fillTriangle(-18, -3, -18, 3, -28, 0);
    flame.setVisible(false);
    container.add(flame);

    // Car chassis & wheels
    const body = this.add.graphics();

    // 4 wheels
    body.fillStyle(0x0f172a, 1);
    body.fillRoundedRect(-14, -13, 10, 4, 1);
    body.fillRoundedRect(6, -13, 10, 4, 1);
    body.fillRoundedRect(-14, 9, 10, 4, 1);
    body.fillRoundedRect(6, 9, 10, 4, 1);

    // Main body
    body.fillStyle(bodyColor, 1);
    body.fillRoundedRect(-18, -10, 36, 20, 5);
    body.lineStyle(2, isLocal ? 0xfacc15 : 0x0f172a, 0.95);
    body.strokeRoundedRect(-18, -10, 36, 20, 5);

    // Racing stripe
    body.fillStyle(0xffffff, 0.65);
    body.fillRect(-16, -2, 32, 4);

    // Windshield & rear window
    body.fillStyle(0x0f172a, 0.85);
    body.fillRoundedRect(2, -7, 8, 14, 2);
    body.fillRoundedRect(-12, -6, 5, 12, 1);

    // Headlights
    body.fillStyle(0xfef08a, 0.95);
    body.fillRect(16, -8, 2, 4);
    body.fillRect(16, 4, 2, 4);

    // Taillights
    body.fillStyle(0xef4444, 0.95);
    body.fillRect(-18, -8, 2, 4);
    body.fillRect(-18, 4, 2, 4);

    container.add(body);

    const labelText = isLocal ? `${snap.displayName} (You)` : snap.displayName;
    const label = this.add
      .text(snap.x, snap.y - 26, labelText, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: isLocal ? 'bold' : 'normal',
        color: isLocal ? '#fde047' : '#e2e8f0',
        backgroundColor: '#0f172a99',
        padding: { x: 5, y: 2 }
      })
      .setOrigin(0.5, 1)
      .setDepth(15);

    const visual: VehicleVisual = {
      container,
      flame,
      label,
      isLocal,
      color: snap.vehicleColor,
      renderX: snap.x,
      renderY: snap.y,
      renderAngle: snap.angle
    };

    this.visuals.set(snap.sessionId, visual);

    if (isLocal) {
      this.cameras.main.startFollow(container, true, 0.14, 0.14);
    }
  }

  override update(time: number, deltaMs: number): void {
    if (this.isDestroyed || !this.room) {
      return;
    }

    const dt = Math.min(deltaMs, 50) / 1000;
    const input = this.sampleInput();

    if (this.phase === 'racing') {
      this.maybeSendInput(time, input);
      this.stepLocalPrediction(input, dt);
    } else {
      this.snapLocalToServer();
    }

    this.updateVisuals(dt);
    this.emitHud(false, time);
  }

  private sampleInput(): Omit<PlayerInput, 'seq'> {
    const touch = this.touchInputRef?.current;
    const k = this.keys;

    const kbThrottle = Boolean(k && (k.up.isDown || k.w.isDown));
    const kbBrake = Boolean(k && (k.down.isDown || k.s.isDown));
    const kbLeft = Boolean(k && (k.left.isDown || k.a.isDown));
    const kbRight = Boolean(k && (k.right.isDown || k.d.isDown));
    const kbBoost = Boolean(k && (k.space.isDown || k.shift.isDown));

    let steer: -1 | 0 | 1 = 0;
    if (kbLeft && !kbRight) steer = -1;
    else if (kbRight && !kbLeft) steer = 1;
    else if (touch && touch.steer !== 0) steer = touch.steer;

    return {
      throttle: kbThrottle || Boolean(touch?.throttle),
      brake: kbBrake || Boolean(touch?.brake),
      steer,
      boost: kbBoost || Boolean(touch?.boost)
    };
  }

  private maybeSendInput(
    time: number,
    input: Omit<PlayerInput, 'seq'>
  ): void {
    const key = `${input.throttle ? 1 : 0}${input.brake ? 1 : 0}${input.steer}${input.boost ? 1 : 0}`;
    const changed = key !== this.lastSentInputKey;
    const intervalElapsed = time - this.lastSentInputAt >= 33;

    if (!changed && !intervalElapsed) {
      return;
    }

    this.inputSeq += 1;
    this.lastSentInputAt = time;
    this.lastSentInputKey = key;

    const packet: PlayerInput = {
      seq: this.inputSeq,
      ...input
    };
    this.room.send('input', packet);
  }

  private isOnTrack(x: number, y: number): boolean {
    const waypoints = this.track.waypoints;
    if (waypoints.length < 2) return true;

    const halfRoad = this.track.roadWidth / 2;
    const halfRoadSq = halfRoad * halfRoad;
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

  private stepLocalPrediction(
    input: Omit<PlayerInput, 'seq'>,
    dt: number
  ): void {
    const serverLocal = this.serverVehicles.get(this.room.sessionId);
    if (!this.localPred.initialized) {
      if (!serverLocal) return;
      this.localPred.initialized = true;
      this.localPred.x = serverLocal.x;
      this.localPred.y = serverLocal.y;
      this.localPred.angle = serverLocal.angle;
      this.localPred.speed = serverLocal.speed;
      this.localPred.boostFuel = serverLocal.boostFuel;
    }

    if (serverLocal?.finished) {
      this.snapLocalToServer();
      return;
    }

    const phys = this.physicsCfg;
    const onTrack = this.isOnTrack(this.localPred.x, this.localPred.y);
    const surfaceMult = onTrack ? 1 : phys.offTrackMultiplier;

    const isBoosting =
      input.boost && input.throttle && this.localPred.boostFuel > 0;
    this.localPred.isBoosting = isBoosting;

    if (isBoosting) {
      this.localPred.boostFuel = Math.max(
        0,
        this.localPred.boostFuel - phys.boostDrainPerSec * dt
      );
    } else {
      this.localPred.boostFuel = Math.min(
        100,
        this.localPred.boostFuel + phys.boostRegenPerSec * dt
      );
    }

    const boostMult = isBoosting ? phys.boostMultiplier : 1;
    const effectiveMaxSpeed = phys.maxSpeed * surfaceMult * boostMult;

    if (input.throttle) {
      this.localPred.speed += phys.acceleration * boostMult * dt;
    } else if (input.brake) {
      if (this.localPred.speed > 0) {
        this.localPred.speed -= phys.brakeDeceleration * dt;
      } else {
        this.localPred.speed -= phys.acceleration * 0.6 * dt;
      }
    } else {
      if (this.localPred.speed > 0) {
        this.localPred.speed = Math.max(
          0,
          this.localPred.speed - phys.friction * dt
        );
      } else if (this.localPred.speed < 0) {
        this.localPred.speed = Math.min(
          0,
          this.localPred.speed + phys.friction * dt
        );
      }
    }

    if (!onTrack && this.localPred.speed > effectiveMaxSpeed) {
      this.localPred.speed = Math.max(
        effectiveMaxSpeed,
        this.localPred.speed - phys.friction * 2.2 * dt
      );
    }

    this.localPred.speed = Math.max(
      -phys.reverseMaxSpeed,
      Math.min(effectiveMaxSpeed, this.localPred.speed)
    );

    const speedRatio = Math.min(1, Math.abs(this.localPred.speed) / 90);
    const turnDir = this.localPred.speed >= 0 ? 1 : -1;
    this.localPred.angle = normalizeAngle(
      this.localPred.angle +
        input.steer * phys.turnRateRad * speedRatio * turnDir * dt
    );

    this.localPred.x +=
      Math.cos(this.localPred.angle) * this.localPred.speed * dt;
    this.localPred.y +=
      Math.sin(this.localPred.angle) * this.localPred.speed * dt;

    // Boost pad prediction
    const vehicleRadius = 18;
    for (const pad of this.track.boostPads) {
      const dx = this.localPred.x - pad.x;
      const dy = this.localPred.y - pad.y;
      const hitRadius = pad.radius + vehicleRadius;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        this.localPred.boostFuel = Math.min(100, this.localPred.boostFuel + 35);
        this.localPred.speed = Math.max(
          this.localPred.speed,
          phys.maxSpeed * phys.boostMultiplier
        );
        this.localPred.isBoosting = true;
        break;
      }
    }

    this.localPred.x = Math.max(
      24,
      Math.min(this.track.worldWidth - 24, this.localPred.x)
    );
    this.localPred.y = Math.max(
      24,
      Math.min(this.track.worldHeight - 24, this.localPred.y)
    );

    // Gentle reconciliation with authoritative server state
    if (serverLocal) {
      const err = Math.hypot(
        serverLocal.x - this.localPred.x,
        serverLocal.y - this.localPred.y
      );
      if (err > 120) {
        this.localPred.x = serverLocal.x;
        this.localPred.y = serverLocal.y;
        this.localPred.angle = serverLocal.angle;
        this.localPred.speed = serverLocal.speed;
        this.localPred.boostFuel = serverLocal.boostFuel;
      } else {
        const blend = 1 - Math.exp(-8 * dt);
        this.localPred.x = Phaser.Math.Linear(
          this.localPred.x,
          serverLocal.x,
          blend
        );
        this.localPred.y = Phaser.Math.Linear(
          this.localPred.y,
          serverLocal.y,
          blend
        );
        this.localPred.angle = lerpAngle(
          this.localPred.angle,
          serverLocal.angle,
          blend
        );
        this.localPred.boostFuel = Phaser.Math.Linear(
          this.localPred.boostFuel,
          serverLocal.boostFuel,
          blend
        );
      }
    }
  }

  private snapLocalToServer(): void {
    const serverLocal = this.serverVehicles.get(this.room.sessionId);
    if (!serverLocal) return;
    this.localPred.initialized = true;
    this.localPred.x = serverLocal.x;
    this.localPred.y = serverLocal.y;
    this.localPred.angle = serverLocal.angle;
    this.localPred.speed = serverLocal.speed;
    this.localPred.boostFuel = serverLocal.boostFuel;
    this.localPred.isBoosting = false;
  }

  private updateVisuals(dt: number): void {
    const remoteAlpha = 1 - Math.exp(-14 * dt);

    for (const [id, visual] of this.visuals.entries()) {
      const snap = this.serverVehicles.get(id);
      if (!snap) continue;

      if (visual.isLocal && this.localPred.initialized) {
        visual.renderX = this.localPred.x;
        visual.renderY = this.localPred.y;
        visual.renderAngle = this.localPred.angle;
        visual.flame.setVisible(
          this.localPred.isBoosting ||
            this.localPred.speed > this.physicsCfg.maxSpeed * 1.05
        );
      } else {
        visual.renderX = Phaser.Math.Linear(
          visual.renderX,
          snap.x,
          remoteAlpha
        );
        visual.renderY = Phaser.Math.Linear(
          visual.renderY,
          snap.y,
          remoteAlpha
        );
        visual.renderAngle = lerpAngle(
          visual.renderAngle,
          snap.angle,
          remoteAlpha
        );
        visual.flame.setVisible(snap.speed > this.physicsCfg.maxSpeed * 1.05);
      }

      visual.container.setPosition(visual.renderX, visual.renderY);
      visual.container.setRotation(visual.renderAngle);
      visual.label.setPosition(visual.renderX, visual.renderY - 26);
    }
  }

  private computeLocalPosition(): number {
    const list = Array.from(this.serverVehicles.values());
    if (list.length === 0) return 1;

    const checkpoints = this.track.checkpoints;
    list.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.lap !== b.lap) return b.lap - a.lap;
      if (a.checkpointIndex !== b.checkpointIndex) {
        return b.checkpointIndex - a.checkpointIndex;
      }
      const nextCp = checkpoints[a.checkpointIndex % checkpoints.length];
      if (!nextCp) return 0;
      const distA = Math.hypot(a.x - nextCp.x, a.y - nextCp.y);
      const distB = Math.hypot(b.x - nextCp.x, b.y - nextCp.y);
      return distA - distB;
    });

    const idx = list.findIndex((v) => v.sessionId === this.room.sessionId);
    return idx >= 0 ? idx + 1 : 1;
  }

  private emitHud(force: boolean, time = 0): void {
    if (!this.callbacks?.onHudUpdate) return;
    if (!force && time - this.lastHudEmitAt < 100) {
      return;
    }

    const local = this.serverVehicles.get(this.room.sessionId);
    const speedPx = this.localPred.initialized
      ? Math.abs(this.localPred.speed)
      : Math.abs(local?.speed ?? 0);
    const boostFuel = this.localPred.initialized
      ? this.localPred.boostFuel
      : (local?.boostFuel ?? 100);

    const hud: CarRaceHudState = {
      lap: local?.lap ?? 1,
      totalLaps: LAPS_TO_WIN,
      position: this.computeLocalPosition(),
      totalRacers: Math.max(1, this.serverVehicles.size),
      speed: Math.round(speedPx * 0.45),
      boostFuel: Math.round(boostFuel),
      phase: this.phase,
      countdown: this.countdown
    };

    const sig = `${hud.lap}|${hud.position}|${hud.totalRacers}|${hud.speed}|${hud.boostFuel}|${hud.phase}|${hud.countdown}`;
    if (!force && sig === this.lastHudSignature) {
      return;
    }

    this.lastHudEmitAt = time;
    this.lastHudSignature = sig;
    this.callbacks.onHudUpdate(hud);
  }

  private cleanup(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;

    for (const unsub of this.unsubHandlers) {
      try {
        unsub();
      } catch {
        // Ignore room teardown errors
      }
    }
    this.unsubHandlers = [];
    this.visuals.clear();
    this.serverVehicles.clear();
  }
}
