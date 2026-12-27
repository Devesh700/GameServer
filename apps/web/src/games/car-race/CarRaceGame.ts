import * as THREE from 'three';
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
import { createCarMesh3D, type CarMesh3D } from './carMesh3d';
import { ParticleSystem3D } from './particles3d';
import { buildTrack3D, type BoostPadVisual } from './track3d';
import type {
  CarRaceCallbacks,
  CarRaceHudState,
  CarRaceMountOptions,
  ServerVehicleSnapshot,
  TouchInputState
} from './types';

interface VehicleVisualState {
  mesh: CarMesh3D;
  isLocal: boolean;
  renderX: number;
  renderZ: number;
  renderAngle: number;
  renderSpeed: number;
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

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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

export class CarRaceGame {
  private readonly track = TRACKS['car-race'];
  private readonly physicsCfg = VEHICLE_PHYSICS['car-race'];

  private readonly container: HTMLElement;
  private readonly room: Room;
  private readonly touchInputRef?: { current: TouchInputState };
  private readonly callbacks?: CarRaceCallbacks;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly particles: ParticleSystem3D;
  private readonly boostPads: BoostPadVisual[];
  private readonly resizeObserver: ResizeObserver;

  private readonly pressedKeys = new Set<string>();
  private readonly serverVehicles = new Map<string, ServerVehicleSnapshot>();
  private readonly visuals = new Map<string, VehicleVisualState>();
  private readonly unsubHandlers: Array<() => void> = [];

  private localPred: LocalPredictionState = {
    initialized: false,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0,
    boostFuel: 100,
    isBoosting: false
  };

  private phase: RoomPhase = 'waiting';
  private countdown = 0;

  private inputSeq = 0;
  private lastSentInputAt = 0;
  private lastSentInputKey = '';

  private lastHudEmitAt = 0;
  private lastHudSignature = '';

  private cameraShake = 0;
  private camPos = new THREE.Vector3();
  private camTarget = new THREE.Vector3();
  private camInitialized = false;

  private rafId = 0;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private smokeAccumulator = 0;
  private isDestroyed = false;

  constructor(options: CarRaceMountOptions) {
    this.container = options.container;
    this.room = options.room;
    this.touchInputRef = options.touchInputRef;
    this.callbacks = options.callbacks;

    const width = this.container.clientWidth || 1280;
    const height = this.container.clientHeight || 720;

    // Scene & Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1120);
    this.scene.fog = new THREE.FogExp2(0x0b1120, 0.00058);

    // Chase Camera
    this.camera = new THREE.PerspectiveCamera(62, width / height, 1, 4000);
    const spawn = this.track.spawnPoints[0];
    this.camera.position.set(spawn.x - 110, 56, spawn.y);
    this.camera.lookAt(spawn.x + 60, 8, spawn.y);

    // WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.container.appendChild(this.renderer.domElement);

    // Lighting
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x1e293b, 0.85);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xf8fafc, 1.35);
    dir.position.set(this.track.worldWidth * 0.6, 650, this.track.worldHeight * 0.35);
    this.scene.add(dir);

    // Build 3D Track & Particles
    const trackAssets = buildTrack3D(this.track);
    this.scene.add(trackAssets.group);
    this.boostPads = trackAssets.boostPads;

    this.particles = new ParticleSystem3D();
    this.scene.add(this.particles.group);

    // Input & Resize listeners
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Colyseus room sync
    this.bindRoomEvents();
    if (this.room.state) {
      this.syncFromRoomState(this.room.state as Record<string, unknown>);
    }

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    this.pressedKeys.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
  };

  private handleResize(): void {
    if (this.isDestroyed) return;
    const width = this.container.clientWidth || 1280;
    const height = this.container.clientHeight || 720;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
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
        const isLocal = id === this.room.sessionId;
        const mesh = createCarMesh3D(snap.displayName, snap.vehicleColor, isLocal);
        mesh.root.position.set(snap.x, 0, snap.y);
        mesh.root.rotation.y = -snap.angle;
        this.scene.add(mesh.root);

        this.visuals.set(id, {
          mesh,
          isLocal,
          renderX: snap.x,
          renderZ: snap.y,
          renderAngle: snap.angle,
          renderSpeed: snap.speed
        });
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

    for (const [id, visual] of this.visuals.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(visual.mesh.root);
        visual.mesh.dispose();
        this.visuals.delete(id);
        this.serverVehicles.delete(id);
      }
    }
  }

  private sampleInput(): Omit<PlayerInput, 'seq'> {
    const touch = this.touchInputRef?.current;

    const kbThrottle =
      this.pressedKeys.has('ArrowUp') || this.pressedKeys.has('KeyW');
    const kbBrake =
      this.pressedKeys.has('ArrowDown') || this.pressedKeys.has('KeyS');
    const kbLeft =
      this.pressedKeys.has('ArrowLeft') || this.pressedKeys.has('KeyA');
    const kbRight =
      this.pressedKeys.has('ArrowRight') || this.pressedKeys.has('KeyD');
    const kbBoost =
      this.pressedKeys.has('Space') ||
      this.pressedKeys.has('ShiftLeft') ||
      this.pressedKeys.has('ShiftRight');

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

    // Outer barrier bounce + spark burst + camera shake
    const minBound = 24;
    const maxX = this.track.worldWidth - 24;
    const maxY = this.track.worldHeight - 24;
    let hitBarrier = false;

    if (this.localPred.x < minBound) {
      this.localPred.x = minBound;
      hitBarrier = true;
    } else if (this.localPred.x > maxX) {
      this.localPred.x = maxX;
      hitBarrier = true;
    }
    if (this.localPred.y < minBound) {
      this.localPred.y = minBound;
      hitBarrier = true;
    } else if (this.localPred.y > maxY) {
      this.localPred.y = maxY;
      hitBarrier = true;
    }

    if (hitBarrier && Math.abs(this.localPred.speed) > 90) {
      this.localPred.speed *= 0.55;
      this.triggerImpact(this.localPred.x, this.localPred.y, 6);
    }

    // Vehicle-to-vehicle collision sparks & local push
    const minCarDist = 34;
    for (const [id, other] of this.serverVehicles.entries()) {
      if (id === this.room.sessionId) continue;
      const dx = this.localPred.x - other.x;
      const dy = this.localPred.y - other.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < minCarDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minCarDist - dist;
        this.localPred.x += nx * overlap * 0.5;
        this.localPred.y += ny * overlap * 0.5;
        this.localPred.speed *= 0.88;
        this.triggerImpact(
          (this.localPred.x + other.x) * 0.5,
          (this.localPred.y + other.y) * 0.5,
          4.5
        );
      }
    }

    // Tire / drift smoke when steering hard at speed or off-track
    this.smokeAccumulator += dt;
    if (
      this.smokeAccumulator >= 0.045 &&
      Math.abs(this.localPred.speed) > 150 &&
      (Math.abs(input.steer) > 0 || !onTrack)
    ) {
      this.smokeAccumulator = 0;
      const backX = this.localPred.x - Math.cos(this.localPred.angle) * 16;
      const backZ = this.localPred.y - Math.sin(this.localPred.angle) * 16;
      this.particles.emitSmoke(backX, 2, backZ);
    }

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
        this.localPred.x = lerp(this.localPred.x, serverLocal.x, blend);
        this.localPred.y = lerp(this.localPred.y, serverLocal.y, blend);
        this.localPred.angle = lerpAngle(
          this.localPred.angle,
          serverLocal.angle,
          blend
        );
        this.localPred.boostFuel = lerp(
          this.localPred.boostFuel,
          serverLocal.boostFuel,
          blend
        );
      }
    }
  }

  private triggerImpact(x: number, z: number, shakeAmount: number): void {
    this.cameraShake = Math.min(10, Math.max(this.cameraShake, shakeAmount));
    this.particles.emitSparks(x, 6, z, 10);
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

  private updateVisuals(input: Omit<PlayerInput, 'seq'>, dt: number): void {
    const remoteAlpha = 1 - Math.exp(-14 * dt);

    for (const [id, visual] of this.visuals.entries()) {
      const snap = this.serverVehicles.get(id);
      if (!snap) continue;

      let boosting = false;
      let braking = false;
      let steerVisual = 0;

      if (visual.isLocal && this.localPred.initialized) {
        visual.renderX = this.localPred.x;
        visual.renderZ = this.localPred.y;
        visual.renderAngle = this.localPred.angle;
        visual.renderSpeed = this.localPred.speed;
        boosting =
          this.localPred.isBoosting ||
          this.localPred.speed > this.physicsCfg.maxSpeed * 1.05;
        braking = input.brake;
        steerVisual = -input.steer * 0.32;
      } else {
        visual.renderX = lerp(visual.renderX, snap.x, remoteAlpha);
        visual.renderZ = lerp(visual.renderZ, snap.y, remoteAlpha);
        visual.renderAngle = lerpAngle(
          visual.renderAngle,
          snap.angle,
          remoteAlpha
        );
        visual.renderSpeed = lerp(visual.renderSpeed, snap.speed, remoteAlpha);
        boosting = snap.speed > this.physicsCfg.maxSpeed * 1.05;
      }

      visual.mesh.root.position.set(visual.renderX, 0, visual.renderZ);
      visual.mesh.root.rotation.y = -visual.renderAngle;

      // Spin wheels proportional to speed
      const wheelSpin = (visual.renderSpeed * dt) / 4.2;
      for (const w of visual.mesh.wheels) {
        w.rotation.y += wheelSpin;
      }

      // Steer front wheels
      visual.mesh.frontLeftPivot.rotation.y = steerVisual;
      visual.mesh.frontRightPivot.rotation.y = steerVisual;

      // Brake taillight glow
      visual.mesh.taillightMat.emissiveIntensity = braking ? 2.4 : 0.9;

      // Exhaust nitro flames
      for (const flame of visual.mesh.exhaustFlames) {
        flame.visible = boosting;
        if (boosting) {
          const flicker = 0.85 + Math.random() * 0.45;
          flame.scale.set(1, flicker, 1);
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    const localVisual = this.visuals.get(this.room.sessionId);
    if (!localVisual) return;

    const fx = Math.cos(localVisual.renderAngle);
    const fz = Math.sin(localVisual.renderAngle);

    const isBoosting =
      this.localPred.isBoosting ||
      localVisual.renderSpeed > this.physicsCfg.maxSpeed * 1.05;

    // Dynamic FOV punch when boosting
    const targetFov = isBoosting ? 74 : 62;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = lerp(this.camera.fov, targetFov, 1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
    }

    const camDist = 110;
    const camHeight = 52;
    const lookAhead = 70;

    const desiredPos = new THREE.Vector3(
      localVisual.renderX - fx * camDist,
      camHeight,
      localVisual.renderZ - fz * camDist
    );
    const desiredTarget = new THREE.Vector3(
      localVisual.renderX + fx * lookAhead,
      8,
      localVisual.renderZ + fz * lookAhead
    );

    if (!this.camInitialized) {
      this.camPos.copy(desiredPos);
      this.camTarget.copy(desiredTarget);
      this.camInitialized = true;
    } else {
      const followAlpha = 1 - Math.exp(-10 * dt);
      this.camPos.lerp(desiredPos, followAlpha);
      this.camTarget.lerp(desiredTarget, followAlpha);
    }

    this.camera.position.copy(this.camPos);

    if (this.cameraShake > 0.05) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.z += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake *= Math.exp(-12 * dt);
    } else {
      this.cameraShake = 0;
    }

    this.camera.lookAt(this.camTarget);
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

  private readonly loop = (now: number): void => {
    if (this.isDestroyed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const deltaMs = now - this.lastFrameTime;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(deltaMs, 0), 50) / 1000;
    this.elapsedTime += dt;

    const input = this.sampleInput();
    if (this.phase === 'racing') {
      this.maybeSendInput(now, input);
      this.stepLocalPrediction(input, dt);
    } else {
      this.snapLocalToServer();
    }

    // Animate 3D boost pads
    for (const pad of this.boostPads) {
      pad.chevron.position.y = 2.5 + Math.sin(this.elapsedTime * 5) * 1.1;
      const s = 1 + Math.sin(this.elapsedTime * 4) * 0.08;
      pad.ring.scale.set(s, s, 1);
    }

    this.updateVisuals(input, dt);
    this.particles.update(dt);
    this.updateCamera(dt);
    this.emitHud(false, now);

    this.renderer.render(this.scene, this.camera);
  };

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;

    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    for (const unsub of this.unsubHandlers) {
      try {
        unsub();
      } catch {
        // Ignore room teardown errors
      }
    }
    this.unsubHandlers.length = 0;

    for (const visual of this.visuals.values()) {
      this.scene.remove(visual.mesh.root);
      visual.mesh.dispose();
    }
    this.visuals.clear();
    this.serverVehicles.clear();

    this.particles.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
