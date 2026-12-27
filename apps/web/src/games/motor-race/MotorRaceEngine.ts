import * as THREE from 'three';
import type { Room } from 'colyseus.js';
import {
  getGear,
  getTrackConfig,
  LAPS_TO_WIN,
  speedToKmh,
  VEHICLE_PHYSICS,
  type MapId,
  type PlayerInput,
  type RaceFinishedEvent,
  type RoomPhase,
  type TrackConfig,
  type Vec2,
  type VehicleStateSnapshot
} from '@gamehub/shared';
import type { TouchInputState } from '@/components/TouchControls';
import { createBike3D, type Bike3DVisual } from './bike3d';
import { createEnvironmentMap } from './envMap';
import { ParticleSystem3D } from './particles3d';
import { createSkyDome, type SkyDomeHandle } from './skyDome';
import { buildMotorTrack3D, type Track3DHandle } from './track3d';
import {
  HIGHWAY_OBSTACLES,
  type MotorRaceCallbacks,
  type MotorRaceCameraMode,
  type MountMotorRaceOptions
} from './types';

interface RacerRuntime {
  sessionId: string;
  visual: Bike3DVisual;
  isLocal: boolean;
  isBot: boolean;
  waypointIndex: number;
  laneOffset: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  steerSmoothed: number;
  angle: number;
  speed: number;
  lean: number;
  pitch: number;
  slipAngle: number;
  boostFuel: number;
  isBoosting: boolean;
  isDrifting: boolean;
  driftCharge: number;
  targetX: number;
  targetY: number;
  targetAngle: number;
  targetSpeed: number;
  targetDrifting: boolean;
  targetDriftCharge: number;
  lap: number;
  checkpointIndex: number;
  finished: boolean;
  finishTimeMs: number;
}

const PHYSICS = VEHICLE_PHYSICS['motor-race'];
const HUD_EMIT_INTERVAL_MS = 100;
const INPUT_SEND_INTERVAL_MS = 33;
const MIN_INPUT_INTERVAL_MS = 18;
const LOCAL_FREE_ROAM_ID = 'local-player';
const CAMERA_MODES: MotorRaceCameraMode[] = [
  'chase',
  'cockpit',
  'bumper',
  'overhead'
];

const TRAFFIC_COLORS = [
  '#ef4444',
  '#3b82f6',
  '#10b981',
  '#eab308',
  '#a855f7',
  '#ec4899',
  '#06b6d4'
];
const TRAFFIC_NAMES = [
  'NightRider',
  'ApexMoto',
  'Veloce',
  'ShadowGP',
  'TurboDuc',
  'DriftR1',
  'NitroZX'
];

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(from: number, to: number, t: number): number {
  return normalizeAngle(from + normalizeAngle(to - from) * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function closestPointOnSegment(
  p: Vec2,
  a: Vec2,
  b: Vec2
): { x: number; y: number; distSq: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const px = p.x - a.x;
    const py = p.y - a.y;
    return { x: a.x, y: a.y, distSq: px * px + py * py };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const distX = p.x - projX;
  const distY = p.y - projY;
  return { x: projX, y: projY, distSq: distX * distX + distY * distY };
}

export class MotorRaceEngine {
  private readonly container: HTMLDivElement;
  private readonly room: Room | null;
  private readonly touchInputRef?: { current: TouchInputState };
  private readonly callbacks?: MotorRaceCallbacks;
  private readonly mapId: MapId;
  private readonly track: TrackConfig;
  private readonly localId: string;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly skyDome: SkyDomeHandle;
  private readonly track3d: Track3DHandle;
  private readonly particles: ParticleSystem3D;
  private readonly resizeObserver: ResizeObserver;

  private racers = new Map<string, RacerRuntime>();
  private pressedKeys = new Set<string>();
  private pendingInputs: PlayerInput[] = [];
  private unsubscribeCallbacks: Array<() => void> = [];

  private phase: RoomPhase = 'waiting';
  private countdown = 0;
  private elapsedMs = 0;
  private totalLaps: number;

  private cameraMode: MotorRaceCameraMode = 'chase';
  private orbitYaw = 0;
  private orbitPitch = 0;
  private isDraggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastOrbitInteractAt = 0;

  private rafId = 0;
  private lastFrameMs = 0;
  private inputSeq = 0;
  private lastInputSentAt = 0;
  private lastSentSignature = '';
  private lastHudEmitAt = 0;
  private lastObstacleHitAt = 0;
  private lastBumpAt = 0;
  private boostPadFlashUntil = 0;
  private miniTurboUntil = 0;
  private nitroSpawnAccum = 0;
  private driftFxAccum = 0;
  private streakAccum = 0;
  private cameraShake = 0;
  private camPos = new THREE.Vector3(600, 30, 260);
  private camLook = new THREE.Vector3(660, 6, 260);

  constructor(options: MountMotorRaceOptions) {
    this.container = options.container;
    this.room = options.room;
    this.touchInputRef = options.touchInputRef;
    this.callbacks = options.callbacks;
    this.localId = this.room ? this.room.sessionId : LOCAL_FREE_ROAM_ID;

    const rawState = (this.room?.state as unknown as Record<string, unknown>) ?? {};
    const stateMapId =
      typeof rawState.mapId === 'string' ? (rawState.mapId as MapId) : undefined;
    this.mapId = options.mapId ?? stateMapId ?? 'alpine-pass';
    this.track = getTrackConfig(this.mapId, 'motor-race');
    this.totalLaps =
      typeof rawState.totalLaps === 'number'
        ? rawState.totalLaps
        : options.mode === 'sprint'
          ? 1
          : LAPS_TO_WIN;

    const width = Math.max(320, this.container.clientWidth || 960);
    const height = Math.max(240, this.container.clientHeight || 600);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1322);
    this.scene.fog = new THREE.FogExp2(0x0d172a, 0.00044);

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.5, 3600);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.envRT = createEnvironmentMap(this.renderer, this.mapId);
    this.scene.environment = this.envRT.texture;

    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    const hemi = new THREE.HemisphereLight(0x4f71a6, 0x161b24, 0.85);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight(0xc9ddff, 1.55);
    this.dirLight.position.set(850, 240, 320);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 750;
    this.dirLight.shadow.camera.left = -180;
    this.dirLight.shadow.camera.right = 180;
    this.dirLight.shadow.camera.top = 180;
    this.dirLight.shadow.camera.bottom = -180;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.track3d = buildMotorTrack3D(this.track, this.mapId);
    this.scene.add(this.track3d.group);

    this.particles = new ParticleSystem3D(320, 36);
    this.scene.add(this.particles.group);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('dblclick', this.handleDoubleClick);

    if (this.room) {
      this.bindRoomEvents();
      this.syncFromRoomState(rawState);
    } else {
      this.initOfflineFreeRoam();
    }

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  cycleCamera(): MotorRaceCameraMode {
    const idx = CAMERA_MODES.indexOf(this.cameraMode);
    const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    this.setCameraMode(next);
    return next;
  }

  setCameraMode(mode: MotorRaceCameraMode): void {
    this.cameraMode = mode;
    this.callbacks?.onCameraModeChange?.(mode);
  }

  resetCameraOrbit(): void {
    this.orbitYaw = 0;
    this.orbitPitch = 0;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.isDraggingOrbit = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.lastOrbitInteractAt = performance.now();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingOrbit) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.orbitYaw = clamp(this.orbitYaw - dx * 0.0065, -Math.PI, Math.PI);
    this.orbitPitch = clamp(this.orbitPitch + dy * 0.005, -0.25, 0.72);
    this.lastOrbitInteractAt = performance.now();
  };

  private handlePointerUp = (): void => {
    this.isDraggingOrbit = false;
  };

  private handleDoubleClick = (): void => {
    this.resetCameraOrbit();
  };

  private initOfflineFreeRoam(): void {
    this.phase = 'racing';
    const spawn = this.track.spawnPoints[0] ?? { x: 640, y: 260, angle: 0 };
    const localVisual = createBike3D('Rider', '#f97316', true);
    localVisual.root.position.set(spawn.x, 0, spawn.y);
    localVisual.root.rotation.y = -spawn.angle;
    this.scene.add(localVisual.root);

    this.racers.set(this.localId, {
      sessionId: this.localId,
      visual: localVisual,
      isLocal: true,
      isBot: false,
      waypointIndex: 1,
      laneOffset: 0,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      steerSmoothed: 0,
      angle: spawn.angle,
      speed: 0,
      lean: 0,
      pitch: 0,
      slipAngle: 0,
      boostFuel: 100,
      isBoosting: false,
      isDrifting: false,
      driftCharge: 0,
      targetX: spawn.x,
      targetY: spawn.y,
      targetAngle: spawn.angle,
      targetSpeed: 0,
      targetDrifting: false,
      targetDriftCharge: 0,
      lap: 1,
      checkpointIndex: 0,
      finished: false,
      finishTimeMs: 0
    });

    const wps = this.track.waypoints;
    const trafficCount = 7;
    for (let i = 0; i < trafficCount; i++) {
      const wpIdx = Math.floor(((i + 1) / (trafficCount + 1)) * wps.length) % wps.length;
      const nextWp = wps[(wpIdx + 1) % wps.length];
      const curWp = wps[wpIdx];
      const angle = Math.atan2(nextWp.y - curWp.y, nextWp.x - curWp.x);
      const laneOffset = ((i % 3) - 1) * 28;
      const rx = -Math.sin(angle) * laneOffset;
      const ry = Math.cos(angle) * laneOffset;
      const startX = curWp.x + rx;
      const startY = curWp.y + ry;

      const id = `traffic-${i + 1}`;
      const visual = createBike3D(
        TRAFFIC_NAMES[i % TRAFFIC_NAMES.length],
        TRAFFIC_COLORS[i % TRAFFIC_COLORS.length],
        false
      );
      visual.root.position.set(startX, 0, startY);
      visual.root.rotation.y = -angle;
      this.scene.add(visual.root);

      const initSpeed = PHYSICS.maxSpeed * (0.55 + (i % 3) * 0.12);
      this.racers.set(id, {
        sessionId: id,
        visual,
        isLocal: false,
        isBot: true,
        waypointIndex: (wpIdx + 1) % wps.length,
        laneOffset,
        x: startX,
        y: startY,
        vx: Math.cos(angle) * initSpeed,
        vy: Math.sin(angle) * initSpeed,
        steerSmoothed: 0,
        angle,
        speed: initSpeed,
        lean: 0,
        pitch: 0,
        slipAngle: 0,
        boostFuel: 100,
        isBoosting: false,
        isDrifting: false,
        driftCharge: 0,
        targetX: startX,
        targetY: startY,
        targetAngle: angle,
        targetSpeed: initSpeed,
        targetDrifting: false,
        targetDriftCharge: 0,
        lap: 1,
        checkpointIndex: 0,
        finished: false,
        finishTimeMs: 0
      });
    }
  }

  private isPointOnTrack(x: number, y: number): boolean {
    const waypoints = this.track.waypoints;
    if (waypoints.length < 2) return true;
    const halfRoadSq = (this.track.roadWidth / 2) * (this.track.roadWidth / 2);
    const pos = { x, y };
    for (let i = 0; i < waypoints.length; i++) {
      const a = waypoints[i];
      const b = waypoints[(i + 1) % waypoints.length];
      if (closestPointOnSegment(pos, a, b).distSq <= halfRoadSq) {
        return true;
      }
    }
    return false;
  }

  private handleResize(): void {
    const width = Math.max(320, this.container.clientWidth || 960);
    const height = Math.max(240, this.container.clientHeight || 600);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!e.repeat && e.code === 'KeyC') {
      this.cycleCamera();
    } else if (!e.repeat && e.code === 'KeyR') {
      this.resetCameraOrbit();
    }
    this.pressedKeys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
  };

  private bindRoomEvents(): void {
    if (!this.room) return;
    const onStateChange = (state: Record<string, unknown>) => {
      this.syncFromRoomState(state);
    };
    const onCountdown = (payload: { countdown?: number }) => {
      const value = Number(payload?.countdown ?? 0);
      this.countdown = value;
      this.callbacks?.onCountdown?.(value);
    };
    const onRaceStart = () => {
      this.phase = 'racing';
      this.callbacks?.onRaceStart?.();
    };
    const onLapCompleted = (payload: {
      sessionId: string;
      lap: number;
      lapTimeMs: number;
    }) => {
      this.callbacks?.onLapCompleted?.(payload);
    };
    const onRaceFinished = (event: RaceFinishedEvent) => {
      this.phase = 'finished';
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
    }
    if (typeof state.countdown === 'number') {
      this.countdown = state.countdown;
    }
    if (typeof state.elapsedMs === 'number') {
      this.elapsedMs = state.elapsedMs;
    }
    if (typeof state.totalLaps === 'number' && state.totalLaps > 0) {
      this.totalLaps = state.totalLaps;
    }

    const vehicles = state.vehicles as
      | Map<string, VehicleStateSnapshot>
      | undefined;
    if (!vehicles || typeof vehicles.forEach !== 'function') return;

    const seenIds = new Set<string>();
    vehicles.forEach((snap, id) => {
      seenIds.add(id);
      let racer = this.racers.get(id);
      if (!racer) {
        const isLocal = id === this.localId;
        const visual = createBike3D(
          snap.displayName || 'Racer',
          snap.vehicleColor || '#f97316',
          isLocal
        );
        visual.root.position.set(snap.x, 0, snap.y);
        visual.root.rotation.y = -snap.angle;
        this.scene.add(visual.root);

        racer = {
          sessionId: id,
          visual,
          isLocal,
          isBot: Boolean(snap.isBot),
          waypointIndex: 1,
          laneOffset: 0,
          x: snap.x,
          y: snap.y,
          vx: Math.cos(snap.angle) * snap.speed,
          vy: Math.sin(snap.angle) * snap.speed,
          steerSmoothed: 0,
          angle: snap.angle,
          speed: snap.speed,
          lean: 0,
          pitch: 0,
          slipAngle: 0,
          boostFuel: snap.boostFuel ?? 100,
          isBoosting: false,
          isDrifting: Boolean(snap.isDrifting),
          driftCharge: Number(snap.driftCharge ?? 0),
          targetX: snap.x,
          targetY: snap.y,
          targetAngle: snap.angle,
          targetSpeed: snap.speed,
          targetDrifting: Boolean(snap.isDrifting),
          targetDriftCharge: Number(snap.driftCharge ?? 0),
          lap: snap.lap ?? 1,
          checkpointIndex: snap.checkpointIndex ?? 0,
          finished: Boolean(snap.finished),
          finishTimeMs: snap.finishTimeMs ?? 0
        };
        this.racers.set(id, racer);
      }

      racer.targetX = Number(snap.x ?? racer.targetX);
      racer.targetY = Number(snap.y ?? racer.targetY);
      racer.targetAngle = Number(snap.angle ?? racer.targetAngle);
      racer.targetSpeed = Number(snap.speed ?? racer.targetSpeed);
      racer.targetDrifting = Boolean(snap.isDrifting);
      racer.targetDriftCharge = Number(snap.driftCharge ?? 0);
      racer.lap = Number(snap.lap ?? racer.lap);
      racer.checkpointIndex = Number(snap.checkpointIndex ?? racer.checkpointIndex);
      racer.boostFuel = Number(snap.boostFuel ?? racer.boostFuel);
      racer.finished = Boolean(snap.finished);
      racer.finishTimeMs = Number(snap.finishTimeMs ?? 0);

      if (racer.isLocal) {
        // Prune acknowledged inputs from buffer using server lastProcessedSeq
        const ackSeq = Number(snap.lastProcessedSeq ?? 0);
        if (ackSeq > 0 && this.pendingInputs.length > 0) {
          this.pendingInputs = this.pendingInputs.filter((p) => p.seq > ackSeq);
        }

        if (this.phase !== 'racing' || racer.finished) {
          racer.x = racer.targetX;
          racer.y = racer.targetY;
          racer.angle = racer.targetAngle;
          racer.speed = racer.targetSpeed;
          racer.vx = Math.cos(racer.angle) * racer.speed;
          racer.vy = Math.sin(racer.angle) * racer.speed;
          racer.isDrifting = racer.targetDrifting;
          racer.driftCharge = racer.targetDriftCharge;
        } else {
          // Lag-free reconciliation: never snap steering/heading on slow connections.
          // Only gently blend position if error grows, and hard-snap only on extreme desync.
          const err = Math.hypot(racer.targetX - racer.x, racer.targetY - racer.y);
          if (err > 240) {
            racer.x = racer.targetX;
            racer.y = racer.targetY;
            racer.angle = racer.targetAngle;
            racer.speed = racer.targetSpeed;
            racer.vx = Math.cos(racer.angle) * racer.speed;
            racer.vy = Math.sin(racer.angle) * racer.speed;
          } else if (err > 18) {
            const blend = this.pendingInputs.length > 4 ? 0.045 : 0.09;
            racer.x = lerp(racer.x, racer.targetX, blend);
            racer.y = lerp(racer.y, racer.targetY, blend);
            racer.angle = lerpAngle(racer.angle, racer.targetAngle, blend * 0.6);
          }
        }
      }
    });

    for (const [id, racer] of this.racers.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(racer.visual.root);
        racer.visual.dispose();
        this.racers.delete(id);
      }
    }
  }

  private readCurrentInput(): Omit<PlayerInput, 'seq'> {
    const touch = this.touchInputRef?.current;
    const keyThrottle =
      this.pressedKeys.has('ArrowUp') || this.pressedKeys.has('KeyW');
    const keyBrake =
      this.pressedKeys.has('ArrowDown') || this.pressedKeys.has('KeyS');
    const keyLeft =
      this.pressedKeys.has('ArrowLeft') || this.pressedKeys.has('KeyA');
    const keyRight =
      this.pressedKeys.has('ArrowRight') || this.pressedKeys.has('KeyD');
    const keyBoost = this.pressedKeys.has('Space');
    const keyDrift =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');

    // Continuous analog steer (-1..1) from keyboard or circular TouchControls wheel
    let steer = 0;
    if (keyLeft && !keyRight) steer = -1;
    else if (keyRight && !keyLeft) steer = 1;
    else if (touch && Math.abs(touch.steer) > 0.02) {
      steer = clamp(touch.steer, -1, 1);
    }

    return {
      throttle: keyThrottle || Boolean(touch?.throttle),
      brake: keyBrake || Boolean(touch?.brake),
      steer,
      boost: keyBoost || Boolean(touch?.boost),
      drift: keyDrift || Boolean(touch?.drift)
    };
  }

  private sendInputIfNeeded(
    time: number,
    input: Omit<PlayerInput, 'seq'>
  ): void {
    if (!this.room) return;
    const steerSig = Math.round(input.steer * 20);
    const signature = `${input.throttle ? 1 : 0}${input.brake ? 1 : 0}${steerSig}${input.boost ? 1 : 0}${input.drift ? 1 : 0}`;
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
    this.pendingInputs.push(packet);
    if (this.pendingInputs.length > 120) {
      this.pendingInputs.shift();
    }
    this.room.send('input', packet);
  }

  private loop = (now: number): void => {
    const deltaMs = Math.min(now - this.lastFrameMs, 50);
    this.lastFrameMs = now;
    const dt = Math.max(0.001, deltaMs / 1000);

    if (!this.room) {
      this.elapsedMs += deltaMs;
    }

    const input = this.readCurrentInput();
    if (this.phase === 'racing') {
      this.sendInputIfNeeded(now, input);
    }

    this.track3d.update(now / 1000);
    this.updateRacers(dt, now, input);
    this.particles.update(dt);
    this.updateCamera(dt, now);
    this.skyDome.update(now / 1000, this.camera.position);
    this.emitHudIfNeeded(now);

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private computeOfflineTrafficInput(racer: RacerRuntime): Omit<PlayerInput, 'seq'> {
    const wps = this.track.waypoints;
    if (wps.length === 0) {
      return { throttle: true, brake: false, steer: 0, boost: false, drift: false };
    }
    const wp = wps[racer.waypointIndex % wps.length];
    const targetX = wp.x + racer.laneOffset;
    const targetY = wp.y + racer.laneOffset;
    const dx = targetX - racer.x;
    const dy = targetY - racer.y;

    if (dx * dx + dy * dy < 105 * 105) {
      racer.waypointIndex = (racer.waypointIndex + 1) % wps.length;
    }

    const targetAngle = Math.atan2(dy, dx);
    const diff = normalizeAngle(targetAngle - racer.angle);
    const steer = clamp(diff * 2.2, -1, 1);
    const shouldBrake =
      Math.abs(diff) > 1.2 && racer.speed > PHYSICS.maxSpeed * 0.6;

    return {
      throttle: !shouldBrake,
      brake: shouldBrake,
      steer,
      boost: false,
      drift: false
    };
  }

  private updateRacers(
    dt: number,
    now: number,
    localInput: Omit<PlayerInput, 'seq'>
  ): void {
    this.nitroSpawnAccum += dt;
    const canSpawnTrail = this.nitroSpawnAccum >= 0.025;
    if (canSpawnTrail) this.nitroSpawnAccum = 0;

    this.driftFxAccum += dt;
    const canSpawnDriftFx = this.driftFxAccum >= 0.032;
    if (canSpawnDriftFx) this.driftFxAccum = 0;

    for (const racer of this.racers.values()) {
      let targetLean = 0;
      let targetPitch = 0;
      let isBraking = false;

      if (racer.isLocal && this.phase === 'racing' && !racer.finished) {
        const prevSpeed = racer.speed;
        this.stepBikeKinematics(racer, localInput, dt, now, true);

        const speedScale = Math.min(1, Math.abs(racer.speed) / 180);
        targetLean = racer.steerSmoothed * speedScale;
        isBraking = localInput.brake && !racer.isDrifting;
        racer.isBoosting =
          (localInput.boost && localInput.throttle && racer.boostFuel > 0) ||
          now < this.boostPadFlashUntil ||
          now < this.miniTurboUntil;

        const accelDelta = (racer.speed - prevSpeed) / dt;
        if (racer.isBoosting) {
          targetPitch = 0.14;
        } else if (isBraking && racer.speed > 40) {
          targetPitch = -0.12;
        } else {
          targetPitch = clamp(accelDelta * 0.00024, -0.1, 0.1);
        }
      } else if (!this.room && racer.isBot) {
        const aiInput = this.computeOfflineTrafficInput(racer);
        this.stepBikeKinematics(racer, aiInput, dt, now, false);
        const speedScale = Math.min(1, Math.abs(racer.speed) / 180);
        targetLean = racer.steerSmoothed * speedScale;
        isBraking = aiInput.brake;
        racer.isBoosting = false;
      } else {
        const prevAngle = racer.angle;
        const prevSpeed = racer.speed;
        racer.x = lerp(racer.x, racer.targetX, Math.min(1, dt * 14));
        racer.y = lerp(racer.y, racer.targetY, Math.min(1, dt * 14));
        racer.angle = lerpAngle(racer.angle, racer.targetAngle, Math.min(1, dt * 14));
        racer.speed = lerp(racer.speed, racer.targetSpeed, Math.min(1, dt * 12));
        racer.isDrifting = racer.targetDrifting;
        racer.driftCharge = racer.targetDriftCharge;

        const angularDelta = normalizeAngle(racer.targetAngle - prevAngle);
        targetLean = clamp(angularDelta * 10, -1, 1);
        racer.isBoosting = racer.speed > PHYSICS.maxSpeed * 1.05;
        targetPitch = clamp((racer.speed - prevSpeed) * 0.001, -0.09, 0.1);
      }

      const maxLeanRad = racer.isDrifting ? 0.68 : 0.54;
      racer.lean = lerp(racer.lean, targetLean, Math.min(1, dt * 11));
      racer.pitch = lerp(racer.pitch, targetPitch, Math.min(1, dt * 10));
      const targetSlip = racer.isDrifting ? -racer.lean * 0.28 : 0;
      racer.slipAngle = lerp(racer.slipAngle, targetSlip, Math.min(1, dt * 10));

      racer.visual.root.position.set(racer.x, 0, racer.y);
      racer.visual.root.rotation.y = -racer.angle;
      racer.visual.slipGroup.rotation.y = racer.slipAngle;
      racer.visual.leanGroup.rotation.x = racer.lean * maxLeanRad;
      racer.visual.pitchGroup.rotation.z = racer.pitch;

      // Hide bike body only in cockpit/bumper first-person cams for local player
      const hideLocalMesh =
        racer.isLocal &&
        (this.cameraMode === 'cockpit' || this.cameraMode === 'bumper');
      racer.visual.leanGroup.visible = !hideLocalMesh;

      const wheelSpin = (racer.speed * dt) / 3.2;
      racer.visual.frontWheel.rotation.z -= wheelSpin;
      racer.visual.rearWheel.rotation.z -= wheelSpin;

      racer.visual.tailLightMat.emissiveIntensity = isBraking ? 3.2 : 1.1;

      if ((racer.isDrifting || (isBraking && Math.abs(racer.speed) > 90)) && canSpawnDriftFx) {
        const rearX = racer.x - Math.cos(racer.angle) * 8;
        const rearZ = racer.y - Math.sin(racer.angle) * 8;
        this.particles.spawnSkidMark(
          rearX,
          rearZ,
          racer.angle - racer.slipAngle,
          racer.isDrifting
        );
        this.particles.spawnDriftSmoke(rearX, rearZ);
        if (racer.isDrifting) {
          this.particles.spawnDriftSparks(rearX, rearZ, racer.angle, racer.driftCharge);
        }
      }

      racer.visual.flameLeft.visible = racer.isBoosting && !hideLocalMesh;
      racer.visual.flameRight.visible = racer.isBoosting && !hideLocalMesh;
      if (racer.isBoosting) {
        const flicker = 0.85 + Math.random() * 0.55;
        racer.visual.flameLeft.scale.set(flicker, 1, 1);
        racer.visual.flameRight.scale.set(flicker, 1, 1);
        if (canSpawnTrail) {
          const ex = racer.x - Math.cos(racer.angle) * 14;
          const ez = racer.y - Math.sin(racer.angle) * 14;
          this.particles.spawnNitroTrail(ex, 4.2, ez, racer.angle);
        }
      }
    }

    this.resolveCollisions(now);
  }

  private resolveCollisions(now: number): void {
    const local = this.racers.get(this.localId);
    if (!local || this.phase !== 'racing') return;

    const minDist = 30;
    const minDistSq = minDist * minDist;
    const restitution = 0.68;

    for (const other of this.racers.values()) {
      if (other.sessionId === local.sessionId) continue;
      const dx = other.x - local.x;
      const dy = other.y - local.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDistSq) continue;

      const dist = Math.max(0.01, Math.sqrt(distSq));
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (minDist - dist) * 0.5 + 0.6;

      local.x -= nx * overlap;
      local.y -= ny * overlap;
      if (!this.room) {
        other.x += nx * overlap;
        other.y += ny * overlap;
      }

      const ovx = this.room ? Math.cos(other.angle) * other.speed : other.vx;
      const ovy = this.room ? Math.sin(other.angle) * other.speed : other.vy;

      const relVn = (ovx - local.vx) * nx + (ovy - local.vy) * ny;
      if (relVn < 0) {
        const impulse = -(1 + restitution) * relVn * 0.55;
        local.vx = (local.vx - impulse * nx) * 0.85;
        local.vy = (local.vy - impulse * ny) * 0.85;
        local.speed = clamp(
          local.vx * Math.cos(local.angle) + local.vy * Math.sin(local.angle),
          -PHYSICS.reverseMaxSpeed,
          PHYSICS.maxSpeed * PHYSICS.boostMultiplier
        );

        if (!this.room) {
          other.vx = (other.vx + impulse * nx) * 0.85;
          other.vy = (other.vy + impulse * ny) * 0.85;
          other.speed = clamp(
            other.vx * Math.cos(other.angle) + other.vy * Math.sin(other.angle),
            -PHYSICS.reverseMaxSpeed,
            PHYSICS.maxSpeed
          );
        }

        if (now - this.lastBumpAt >= 260) {
          this.lastBumpAt = now;
          this.cameraShake = Math.max(this.cameraShake, 3.4);
          const hitX = (local.x + other.x) / 2;
          const hitZ = (local.y + other.y) / 2;
          this.particles.spawnSparkBurst(hitX, 5.5, hitZ, 22);
          this.particles.spawnDriftSmoke(hitX, hitZ);
        }
      }
    }
  }

  private stepBikeKinematics(
    racer: RacerRuntime,
    input: Omit<PlayerInput, 'seq'>,
    dt: number,
    now: number,
    isLocalPlayer: boolean
  ): void {
    const onTrack = this.isPointOnTrack(racer.x, racer.y);
    const surfaceMult = onTrack ? 1 : PHYSICS.offTrackMultiplier;

    const rampRate =
      Math.abs(input.steer) < 0.05
        ? PHYSICS.steerRampRate * 1.4
        : PHYSICS.steerRampRate;
    const steerDelta = input.steer - racer.steerSmoothed;
    const maxStep = rampRate * dt;
    if (Math.abs(steerDelta) <= maxStep) {
      racer.steerSmoothed = input.steer;
    } else {
      racer.steerSmoothed += Math.sign(steerDelta) * maxStep;
    }

    let fx = Math.cos(racer.angle);
    let fy = Math.sin(racer.angle);
    let rx = -fy;
    let ry = fx;

    let forwardSpeed = racer.vx * fx + racer.vy * fy;
    let lateralSpeed = racer.vx * rx + racer.vy * ry;

    const wantsDrift =
      Boolean(input.drift) || (input.brake && Math.abs(input.steer) > 0.15);
    const canDrift =
      isLocalPlayer &&
      wantsDrift &&
      forwardSpeed >= PHYSICS.maxSpeed * 0.35 &&
      (Math.abs(input.steer) > 0.15 || racer.isDrifting);

    if (canDrift) {
      racer.isDrifting = true;
      racer.driftCharge = Math.min(100, racer.driftCharge + 55 * dt);
      racer.boostFuel = Math.min(
        100,
        racer.boostFuel + PHYSICS.driftNitroGainPerSec * dt
      );
    } else if (racer.isDrifting) {
      if (racer.driftCharge >= PHYSICS.miniTurboThreshold) {
        this.miniTurboUntil = now + 900;
        forwardSpeed = Math.max(
          forwardSpeed,
          PHYSICS.maxSpeed * PHYSICS.miniTurboBoostMultiplier
        );
      }
      racer.isDrifting = false;
      racer.driftCharge = 0;
    }

    const miniTurboMult =
      isLocalPlayer && now < this.miniTurboUntil
        ? PHYSICS.miniTurboBoostMultiplier
        : 1;

    const isBoosting =
      isLocalPlayer && input.boost && input.throttle && racer.boostFuel > 0;
    if (isBoosting) {
      racer.boostFuel = Math.max(0, racer.boostFuel - PHYSICS.boostDrainPerSec * dt);
    } else if (!racer.isDrifting) {
      racer.boostFuel = Math.min(100, racer.boostFuel + PHYSICS.boostRegenPerSec * dt);
    }

    const boostMult = Math.max(
      isBoosting ? PHYSICS.boostMultiplier : 1,
      miniTurboMult
    );
    const driftSpeedMult =
      racer.isDrifting && boostMult === 1 ? PHYSICS.driftSpeedRetention : 1;
    const speedCapMult = isLocalPlayer ? 1 : 0.72;
    const effectiveMaxSpeed =
      PHYSICS.maxSpeed * speedCapMult * surfaceMult * boostMult * driftSpeedMult;

    // Torque curve + quadratic aerodynamic drag + rolling resistance
    const speedFactor = Math.min(
      1,
      Math.abs(forwardSpeed) / Math.max(1, effectiveMaxSpeed)
    );
    const torqueScale = 1.25 - 0.55 * speedFactor;
    const aeroDrag = PHYSICS.aeroDragCoeff * forwardSpeed * Math.abs(forwardSpeed);
    const rollingRes =
      Math.abs(forwardSpeed) > 1
        ? Math.sign(forwardSpeed) * PHYSICS.rollingResistance * (onTrack ? 1 : 2.2)
        : 0;

    if (racer.isDrifting) {
      const targetDriftSpeed =
        PHYSICS.maxSpeed * surfaceMult * PHYSICS.driftSpeedRetention;
      if (forwardSpeed < targetDriftSpeed && input.throttle) {
        forwardSpeed += PHYSICS.acceleration * 0.85 * torqueScale * dt;
      } else if (forwardSpeed > effectiveMaxSpeed) {
        forwardSpeed = Math.max(
          effectiveMaxSpeed,
          forwardSpeed - PHYSICS.friction * 0.7 * dt
        );
      }
    } else if (input.throttle) {
      forwardSpeed +=
        (PHYSICS.acceleration * boostMult * torqueScale -
          aeroDrag * 0.35 -
          rollingRes * 0.25) *
        dt;
    } else if (input.brake) {
      if (forwardSpeed > 0) {
        forwardSpeed -= (PHYSICS.brakeDeceleration + aeroDrag + rollingRes) * dt;
      } else {
        forwardSpeed -= PHYSICS.acceleration * 0.6 * dt;
      }
    } else {
      const totalCoastDecel = aeroDrag + rollingRes;
      if (forwardSpeed > 0) {
        forwardSpeed = Math.max(0, forwardSpeed - totalCoastDecel * dt);
      } else if (forwardSpeed < 0) {
        forwardSpeed = Math.min(0, forwardSpeed - totalCoastDecel * dt);
      }
    }

    if (!onTrack && forwardSpeed > effectiveMaxSpeed) {
      forwardSpeed = Math.max(
        effectiveMaxSpeed,
        forwardSpeed - PHYSICS.friction * 2.2 * dt
      );
    }

    forwardSpeed = clamp(forwardSpeed, -PHYSICS.reverseMaxSpeed, effectiveMaxSpeed);

    // Bicycle / Ackermann steering: omega = v * tan(delta) / wheelbase
    const highSpeedUndersteer = racer.isDrifting
      ? 1
      : 1 - 0.25 * Math.min(1, Math.abs(forwardSpeed) / PHYSICS.maxSpeed);
    const turnMult = racer.isDrifting ? PHYSICS.driftTurnMultiplier : 1;
    const steerAngle =
      racer.steerSmoothed *
      PHYSICS.maxSteerAngleRad *
      turnMult *
      highSpeedUndersteer;
    const angularVel = (forwardSpeed * Math.tan(steerAngle)) / PHYSICS.wheelbase;
    racer.angle = normalizeAngle(racer.angle + angularVel * dt);

    fx = Math.cos(racer.angle);
    fy = Math.sin(racer.angle);
    rx = -fy;
    ry = fx;

    // Centrifugal load transfer + tire slip
    const centrifugalAccel = Math.abs(forwardSpeed * angularVel);
    const slipLoadFactor =
      1 / (1 + centrifugalAccel * PHYSICS.weightTransferCoeff * 0.0012);
    const grip =
      (racer.isDrifting ? PHYSICS.driftLateralGrip : PHYSICS.lateralGrip) *
      (onTrack ? 1 : 0.75) *
      slipLoadFactor;
    lateralSpeed *= Math.exp(-grip * dt);

    const slipDrag = Math.abs(lateralSpeed) * 0.28 * dt;
    if (forwardSpeed > slipDrag) {
      forwardSpeed -= slipDrag;
    }

    racer.vx = fx * forwardSpeed + rx * lateralSpeed;
    racer.vy = fy * forwardSpeed + ry * lateralSpeed;
    racer.speed = forwardSpeed;

    racer.x += racer.vx * dt;
    racer.y += racer.vy * dt;

    let bounced = false;
    const maxCorridorDist = this.track.roadWidth / 2 + 75;
    if (this.track.waypoints.length >= 2) {
      const pos = { x: racer.x, y: racer.y };
      let bestDistSq = Infinity;
      let bestProjX = racer.x;
      let bestProjY = racer.y;
      for (let i = 0; i < this.track.waypoints.length; i++) {
        const a = this.track.waypoints[i];
        const b = this.track.waypoints[(i + 1) % this.track.waypoints.length];
        const hit = closestPointOnSegment(pos, a, b);
        if (hit.distSq < bestDistSq) {
          bestDistSq = hit.distSq;
          bestProjX = hit.x;
          bestProjY = hit.y;
        }
      }
      if (bestDistSq > maxCorridorDist * maxCorridorDist) {
        const dist = Math.sqrt(bestDistSq);
        const nx = (racer.x - bestProjX) / dist;
        const ny = (racer.y - bestProjY) / dist;
        racer.x = bestProjX + nx * maxCorridorDist;
        racer.y = bestProjY + ny * maxCorridorDist;
        bounced = true;
      }
    }

    if (
      racer.x < 24 ||
      racer.x > this.track.worldWidth - 24 ||
      racer.y < 24 ||
      racer.y > this.track.worldHeight - 24
    ) {
      racer.x = clamp(racer.x, 24, this.track.worldWidth - 24);
      racer.y = clamp(racer.y, 24, this.track.worldHeight - 24);
      bounced = true;
    }

    if (bounced) {
      racer.speed *= 0.65;
      racer.vx *= 0.65;
      racer.vy *= 0.65;
      if (isLocalPlayer && now - this.lastBumpAt > 350) {
        this.lastBumpAt = now;
        this.cameraShake = Math.max(this.cameraShake, 2.4);
        this.particles.spawnSparkBurst(racer.x, 5, racer.y, 16);
      }
    }

    if (!isLocalPlayer) return;

    const vehicleRadius = 14;
    for (const pad of this.track.boostPads) {
      const dx = racer.x - pad.x;
      const dy = racer.y - pad.y;
      const hitR = pad.radius + vehicleRadius;
      if (dx * dx + dy * dy <= hitR * hitR) {
        racer.boostFuel = Math.min(100, racer.boostFuel + 45);
        racer.speed = Math.max(racer.speed, PHYSICS.maxSpeed * PHYSICS.boostMultiplier);
        racer.vx = Math.cos(racer.angle) * racer.speed;
        racer.vy = Math.sin(racer.angle) * racer.speed;
        this.boostPadFlashUntil = now + 650;
        break;
      }
    }

    if (now - this.lastObstacleHitAt >= 1200) {
      for (const obs of HIGHWAY_OBSTACLES) {
        const dx = racer.x - obs.x;
        const dy = racer.y - obs.y;
        const hitR = obs.radius + vehicleRadius;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.lastObstacleHitAt = now;
          racer.speed *= 0.55;
          racer.vx *= 0.55;
          racer.vy *= 0.55;
          this.cameraShake = Math.max(this.cameraShake, 3.8);
          this.particles.spawnSparkBurst(obs.x, 7, obs.y, 20);
          break;
        }
      }
    }
  }

  private updateCamera(dt: number, now: number): void {
    const local = this.racers.get(this.localId);
    if (!local) return;

    // Auto-ease orbit back toward 0 after 3s idle
    if (!this.isDraggingOrbit && now - this.lastOrbitInteractAt > 3000) {
      const ease = 1 - Math.exp(-2.2 * dt);
      this.orbitYaw = lerp(this.orbitYaw, 0, ease);
      this.orbitPitch = lerp(this.orbitPitch, 0, ease);
    }

    const viewAngle = local.angle + this.orbitYaw;
    const fx = Math.cos(viewAngle);
    const fz = Math.sin(viewAngle);
    const bikeFx = Math.cos(local.angle);
    const bikeFz = Math.sin(local.angle);
    const speedRatio = clamp(Math.abs(local.speed) / PHYSICS.maxSpeed, 0, 1.35);

    const targetFov =
      this.cameraMode === 'overhead'
        ? 54
        : local.isBoosting
          ? 78
          : 60 + Math.min(1, speedRatio) * 12;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = lerp(
        this.camera.fov,
        targetFov,
        1 - Math.exp(-6 * dt)
      );
      this.camera.updateProjectionMatrix();
    }

    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;

    if (this.cameraMode === 'cockpit') {
      desiredPos = new THREE.Vector3(
        local.x + bikeFx * 3.5,
        11.2,
        local.y + bikeFz * 3.5
      );
      desiredLook = new THREE.Vector3(
        local.x + fx * 55,
        8.5 - this.orbitPitch * 22,
        local.y + fz * 55
      );
      this.camPos.copy(desiredPos);
      this.camLook.lerp(desiredLook, 1 - Math.exp(-22 * dt));
    } else if (this.cameraMode === 'bumper') {
      desiredPos = new THREE.Vector3(
        local.x + bikeFx * 12.2,
        4.6,
        local.y + bikeFz * 12.2
      );
      desiredLook = new THREE.Vector3(
        local.x + fx * 60,
        4.2 - this.orbitPitch * 18,
        local.y + fz * 60
      );
      this.camPos.copy(desiredPos);
      this.camLook.lerp(desiredLook, 1 - Math.exp(-24 * dt));
    } else if (this.cameraMode === 'overhead') {
      desiredPos = new THREE.Vector3(
        local.x - fx * 68,
        105 + this.orbitPitch * 45,
        local.y - fz * 68
      );
      desiredLook = new THREE.Vector3(
        local.x + bikeFx * 24,
        2,
        local.y + bikeFz * 24
      );
      this.camPos.lerp(desiredPos, 1 - Math.exp(-8 * dt));
      this.camLook.lerp(desiredLook, 1 - Math.exp(-12 * dt));
    } else {
      // 'chase'
      const pullBack = 32 + speedRatio * 4 + (local.isBoosting ? 2.5 : 0);
      const camHeight =
        14.5 + speedRatio * 1.2 + Math.sin(this.orbitPitch) * 26;
      desiredPos = new THREE.Vector3(
        local.x - fx * pullBack,
        Math.max(4.5, camHeight),
        local.y - fz * pullBack
      );
      desiredLook = new THREE.Vector3(
        local.x + fx * 30,
        6.5,
        local.y + fz * 30
      );
      this.camPos.lerp(desiredPos, 1 - Math.exp(-10 * dt));
      this.camLook.lerp(desiredLook, 1 - Math.exp(-14 * dt));
    }

    if (this.cameraShake > 0.05) {
      const sx = (Math.random() - 0.5) * this.cameraShake;
      const sy = (Math.random() - 0.5) * this.cameraShake * 0.7;
      const sz = (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.set(
        this.camPos.x + sx,
        this.camPos.y + sy,
        this.camPos.z + sz
      );
      this.cameraShake = lerp(this.cameraShake, 0, Math.min(1, dt * 12));
    } else {
      this.camera.position.copy(this.camPos);
    }

    this.camera.lookAt(this.camLook);

    this.dirLight.position.set(local.x + 150, 220, local.y - 110);
    this.dirLight.target.position.set(local.x, 0, local.y);
    this.dirLight.target.updateMatrixWorld();

    if (local.isBoosting || Math.abs(local.speed) > PHYSICS.maxSpeed * 0.78) {
      this.streakAccum += dt;
      const interval = local.isBoosting ? 0.02 : 0.048;
      if (this.streakAccum >= interval && now > 0) {
        this.streakAccum = 0;
        this.particles.spawnSpeedStreak(
          this.camPos.x,
          this.camPos.y,
          this.camPos.z,
          local.angle,
          local.isBoosting
        );
      }
    }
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
        this.track.checkpoints[a.checkpointIndex % this.track.checkpoints.length];
      if (!nextCp) return 0;
      return (
        Math.hypot(a.x - nextCp.x, a.y - nextCp.y) -
        Math.hypot(b.x - nextCp.x, b.y - nextCp.y)
      );
    });

    const idx = list.findIndex((r) => r.isLocal);
    return idx >= 0 ? idx + 1 : 1;
  }

  private emitHudIfNeeded(now: number): void {
    if (!this.callbacks?.onHudUpdate) return;
    if (now - this.lastHudEmitAt < HUD_EMIT_INTERVAL_MS) return;
    this.lastHudEmitAt = now;

    const local = this.racers.get(this.localId);
    const rawSpeed = local?.speed ?? 0;
    this.callbacks.onHudUpdate({
      lap: local?.lap ?? 1,
      totalLaps: this.totalLaps,
      position: this.computeLocalPosition(),
      totalRacers: Math.max(1, this.racers.size),
      speed: speedToKmh(rawSpeed, 'motor-race'),
      gear: getGear(rawSpeed, PHYSICS.maxSpeed),
      boostFuel: Math.round(local?.boostFuel ?? 100),
      phase: this.phase,
      countdown: this.countdown,
      elapsedMs: this.elapsedMs,
      isDrifting: local?.isDrifting ?? false,
      driftCharge: Math.round(local?.driftCharge ?? 0),
      cameraMode: this.cameraMode
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    canvas.removeEventListener('dblclick', this.handleDoubleClick);

    for (const unsub of this.unsubscribeCallbacks) {
      if (typeof unsub === 'function') {
        unsub();
      }
    }
    this.unsubscribeCallbacks = [];

    for (const racer of this.racers.values()) {
      this.scene.remove(racer.visual.root);
      racer.visual.dispose();
    }
    this.racers.clear();

    this.envRT.dispose();
    this.skyDome.dispose();
    this.particles.dispose();
    this.track3d.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
