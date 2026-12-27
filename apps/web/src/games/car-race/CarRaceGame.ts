import * as THREE from 'three';
import type { Room } from 'colyseus.js';
import {
  getGear,
  getTrackConfig,
  LAPS_TO_WIN,
  speedToKmh,
  VEHICLE_PHYSICS,
  type GameMode,
  type MapId,
  type PlayerInput,
  type RaceFinishedEvent,
  type RoomPhase,
  type TrackConfig,
  type Vec2
} from '@gamehub/shared';
import { createCarMesh3D, type CarMesh3D } from './carMesh3d';
import { ParticleSystem3D } from './particles3d';
import {
  buildTrack3D,
  type BoostPadVisual,
  type MapAtmosphere,
  type Track3DAssets
} from './track3d';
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
  renderSlip: number;
  renderPitch: number;
  renderRoll: number;
}

interface LocalPredictionState {
  initialized: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  steerSmoothed: number;
  boostFuel: number;
  isBoosting: boolean;
  isDrifting: boolean;
  driftCharge: number;
  miniTurboRemaining: number;
  accelSignal: number;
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

function createSkyDome(atmosphere: MapAtmosphere): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, atmosphere.skyTop);
    grad.addColorStop(0.55, atmosphere.skyHorizon);
    grad.addColorStop(1, atmosphere.skyHorizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const geo = new THREE.SphereGeometry(3400, 24, 14);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false
  });
  return new THREE.Mesh(geo, mat);
}

function generateEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  atmosphere: MapAtmosphere
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const envSky = createSkyDome(atmosphere);
  envScene.add(envSky);

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(180, 12, 12),
    new THREE.MeshBasicMaterial({ color: atmosphere.sunColor })
  );
  sunDisc.position.set(1200, 1400, -900);
  envScene.add(sunDisc);

  const envGround = new THREE.Mesh(
    new THREE.PlaneGeometry(5000, 5000),
    new THREE.MeshBasicMaterial({ color: atmosphere.hemiGround })
  );
  envGround.rotation.x = -Math.PI / 2;
  envGround.position.y = -20;
  envScene.add(envGround);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envSky.geometry.dispose();
  (envSky.material as THREE.Material).dispose();
  sunDisc.geometry.dispose();
  (sunDisc.material as THREE.Material).dispose();
  envGround.geometry.dispose();
  (envGround.material as THREE.Material).dispose();
  return envRT;
}

function createSpeedLines(camera: THREE.PerspectiveCamera): {
  lines: THREE.LineSegments;
  material: THREE.LineBasicMaterial;
} {
  const count = 24;
  const positions = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const innerR = 5.0 + (i % 3) * 0.6;
    const outerR = innerR + 2.2 + (i % 2) * 1.0;
    const idx = i * 6;
    positions[idx] = Math.cos(a) * innerR;
    positions[idx + 1] = Math.sin(a) * innerR * 0.65;
    positions[idx + 2] = -12;
    positions[idx + 3] = Math.cos(a) * outerR;
    positions[idx + 4] = Math.sin(a) * outerR * 0.65;
    positions[idx + 5] = -14;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthTest: false
  });
  const lines = new THREE.LineSegments(geo, material);
  lines.frustumCulled = false;
  camera.add(lines);
  return { lines, material };
}

export class CarRaceGame {
  private readonly track: TrackConfig;
  private readonly mapId: MapId;
  private readonly mode: GameMode;
  private readonly physicsCfg = VEHICLE_PHYSICS['car-race'];

  private readonly container: HTMLElement;
  private readonly room: Room;
  private readonly touchInputRef?: { current: TouchInputState };
  private readonly callbacks?: CarRaceCallbacks;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly skyDome: THREE.Mesh;
  private readonly trackAssets: Track3DAssets;
  private readonly particles: ParticleSystem3D;
  private readonly boostPads: BoostPadVisual[];
  private readonly speedLines: THREE.LineSegments;
  private readonly speedLinesMat: THREE.LineBasicMaterial;
  private readonly resizeObserver: ResizeObserver;

  private readonly pressedKeys = new Set<string>();
  private readonly serverVehicles = new Map<string, ServerVehicleSnapshot>();
  private readonly visuals = new Map<string, VehicleVisualState>();
  private readonly unsubHandlers: Array<() => void> = [];

  private localPred: LocalPredictionState = {
    initialized: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    speed: 0,
    steerSmoothed: 0,
    boostFuel: 100,
    isBoosting: false,
    isDrifting: false,
    driftCharge: 0,
    miniTurboRemaining: 0,
    accelSignal: 0
  };

  private phase: RoomPhase = 'waiting';
  private countdown = 0;
  private totalLaps = LAPS_TO_WIN;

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
  private skidAccumulator = 0;
  private isDestroyed = false;

  constructor(options: CarRaceMountOptions) {
    this.container = options.container;
    this.room = options.room;
    this.touchInputRef = options.touchInputRef;
    this.callbacks = options.callbacks;

    const stateObj = (this.room.state ?? {}) as Record<string, unknown>;
    this.mapId =
      options.mapId ??
      (stateObj.mapId as MapId | undefined) ??
      'coastal-highway';
    this.mode =
      options.mode ?? (stateObj.mode as GameMode | undefined) ?? 'circuit';
    this.totalLaps =
      typeof stateObj.totalLaps === 'number'
        ? stateObj.totalLaps
        : this.mode === 'sprint'
          ? 1
          : LAPS_TO_WIN;
    this.track = getTrackConfig(this.mapId, 'car-race');

    const width = this.container.clientWidth || 1280;
    const height = this.container.clientHeight || 720;

    // WebGL Renderer with ACES Filmic Tone Mapping & PCF Soft Shadows
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // Build 3D Track & Atmosphere
    this.trackAssets = buildTrack3D(this.track, this.mapId);
    const atm = this.trackAssets.atmosphere;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(atm.fogColor);
    this.scene.fog = new THREE.Fog(atm.fogColor, 700, 2600);

    // Environment Reflections (PMREMGenerator)
    this.envRT = generateEnvironmentMap(this.renderer, atm);
    this.scene.environment = this.envRT.texture;

    this.skyDome = createSkyDome(atm);
    this.skyDome.position.set(
      this.track.worldWidth / 2,
      0,
      this.track.worldHeight / 2
    );
    this.scene.add(this.skyDome);

    // Chase Camera + Speed Lines
    this.camera = new THREE.PerspectiveCamera(60, width / height, 1, 4800);
    const spawn = this.track.spawnPoints[0];
    this.camera.position.set(spawn.x - 105, 50, spawn.y);
    this.camera.lookAt(spawn.x + 60, 8, spawn.y);
    this.scene.add(this.camera);

    const sl = createSpeedLines(this.camera);
    this.speedLines = sl.lines;
    this.speedLinesMat = sl.material;

    // Natural Daylight + Shadow-Casting Sun
    const hemi = new THREE.HemisphereLight(atm.hemiSky, atm.hemiGround, 0.9);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(atm.sunColor, atm.sunIntensity);
    this.sunLight.position.set(spawn.x + 240, 380, spawn.y - 160);
    this.sunLight.target.position.set(spawn.x, 0, spawn.y);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 50;
    this.sunLight.shadow.camera.far = 1200;
    this.sunLight.shadow.camera.left = -260;
    this.sunLight.shadow.camera.right = 260;
    this.sunLight.shadow.camera.top = 260;
    this.sunLight.shadow.camera.bottom = -260;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.scene.add(this.trackAssets.group);
    this.boostPads = this.trackAssets.boostPads;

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
    if (typeof state.totalLaps === 'number' && state.totalLaps > 0) {
      this.totalLaps = state.totalLaps;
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
        lastProcessedSeq: Number(raw.lastProcessedSeq ?? 0),
        isDrifting: Boolean(raw.isDrifting),
        driftCharge: Number(raw.driftCharge ?? 0)
      };

      this.serverVehicles.set(id, snap);

      if (!this.visuals.has(id)) {
        const isLocal = id === this.room.sessionId;
        const mesh = createCarMesh3D(
          snap.displayName,
          snap.vehicleColor,
          isLocal
        );
        mesh.root.position.set(snap.x, 0, snap.y);
        mesh.root.rotation.y = -snap.angle;
        this.scene.add(mesh.root);

        this.visuals.set(id, {
          mesh,
          isLocal,
          renderX: snap.x,
          renderZ: snap.y,
          renderAngle: snap.angle,
          renderSpeed: snap.speed,
          renderSlip: 0,
          renderPitch: 0,
          renderRoll: 0
        });
      }

      if (id === this.room.sessionId) {
        const phaseReset =
          (prevPhase === 'finished' || prevPhase === 'racing') &&
          (nextPhase === 'waiting' || nextPhase === 'countdown');
        if (!this.localPred.initialized || phaseReset) {
          this.initLocalPrediction(snap);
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

  private initLocalPrediction(snap: ServerVehicleSnapshot): void {
    this.localPred.initialized = true;
    this.localPred.x = snap.x;
    this.localPred.y = snap.y;
    this.localPred.angle = snap.angle;
    this.localPred.speed = snap.speed;
    this.localPred.vx = Math.cos(snap.angle) * snap.speed;
    this.localPred.vy = Math.sin(snap.angle) * snap.speed;
    this.localPred.steerSmoothed = 0;
    this.localPred.boostFuel = snap.boostFuel;
    this.localPred.isBoosting = false;
    this.localPred.isDrifting = false;
    this.localPred.driftCharge = 0;
    this.localPred.miniTurboRemaining = 0;
    this.localPred.accelSignal = 0;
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
    const kbBoost = this.pressedKeys.has('Space');
    const kbDrift =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');

    let steer: -1 | 0 | 1 = 0;
    if (kbLeft && !kbRight) steer = -1;
    else if (kbRight && !kbLeft) steer = 1;
    else if (touch && touch.steer !== 0) steer = touch.steer;

    const brake = kbBrake || Boolean(touch?.brake);
    const drift =
      kbDrift || Boolean(touch?.drift) || (brake && steer !== 0);

    return {
      throttle: kbThrottle || Boolean(touch?.throttle),
      brake,
      steer,
      boost: kbBoost || Boolean(touch?.boost),
      drift
    };
  }

  private maybeSendInput(
    time: number,
    input: Omit<PlayerInput, 'seq'>
  ): void {
    const key = `${input.throttle ? 1 : 0}${input.brake ? 1 : 0}${input.steer}${input.boost ? 1 : 0}${input.drift ? 1 : 0}`;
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
      this.initLocalPrediction(serverLocal);
    }

    if (serverLocal?.finished) {
      this.snapLocalToServer();
      return;
    }

    const phys = this.physicsCfg;
    const onTrack = this.isOnTrack(this.localPred.x, this.localPred.y);
    const surfaceMult = onTrack ? 1 : phys.offTrackMultiplier;

    // 1. Progressive steering ramp
    const rampRate =
      input.steer === 0 ? phys.steerRampRate * 1.4 : phys.steerRampRate;
    const steerDelta = input.steer - this.localPred.steerSmoothed;
    const maxStep = rampRate * dt;
    if (Math.abs(steerDelta) <= maxStep) {
      this.localPred.steerSmoothed = input.steer;
    } else {
      this.localPred.steerSmoothed += Math.sign(steerDelta) * maxStep;
    }

    // 2. Decompose velocity into forward & lateral components
    let fx = Math.cos(this.localPred.angle);
    let fy = Math.sin(this.localPred.angle);
    let rx = -fy;
    let ry = fx;

    let forwardSpeed = this.localPred.vx * fx + this.localPred.vy * fy;
    let lateralSpeed = this.localPred.vx * rx + this.localPred.vy * ry;
    const prevForwardSpeed = forwardSpeed;

    // 3. Drift & Mini-Turbo
    const wantsDrift = Boolean(input.drift) || (input.brake && input.steer !== 0);
    const canDrift =
      wantsDrift &&
      forwardSpeed >= phys.maxSpeed * 0.35 &&
      (input.steer !== 0 || this.localPred.isDrifting);

    if (canDrift) {
      this.localPred.isDrifting = true;
      this.localPred.driftCharge = Math.min(
        100,
        this.localPred.driftCharge + 55 * dt
      );
      this.localPred.boostFuel = Math.min(
        100,
        this.localPred.boostFuel + phys.driftNitroGainPerSec * dt
      );
    } else if (this.localPred.isDrifting) {
      if (this.localPred.driftCharge >= phys.miniTurboThreshold) {
        this.localPred.miniTurboRemaining = 0.9;
        forwardSpeed = Math.max(
          forwardSpeed,
          phys.maxSpeed * phys.miniTurboBoostMultiplier
        );
      }
      this.localPred.isDrifting = false;
      this.localPred.driftCharge = 0;
    }

    if (this.localPred.miniTurboRemaining > 0) {
      this.localPred.miniTurboRemaining = Math.max(
        0,
        this.localPred.miniTurboRemaining - dt
      );
    }

    const isBoosting =
      input.boost && input.throttle && this.localPred.boostFuel > 0;
    this.localPred.isBoosting = isBoosting;

    if (isBoosting) {
      this.localPred.boostFuel = Math.max(
        0,
        this.localPred.boostFuel - phys.boostDrainPerSec * dt
      );
    } else if (!this.localPred.isDrifting) {
      this.localPred.boostFuel = Math.min(
        100,
        this.localPred.boostFuel + phys.boostRegenPerSec * dt
      );
    }

    const miniTurboMult =
      this.localPred.miniTurboRemaining > 0 ? phys.miniTurboBoostMultiplier : 1;
    const boostMult = Math.max(
      isBoosting ? phys.boostMultiplier : 1,
      miniTurboMult
    );
    const driftSpeedMult =
      this.localPred.isDrifting && boostMult === 1
        ? phys.driftSpeedRetention
        : 1;
    const effectiveMaxSpeed =
      phys.maxSpeed * surfaceMult * boostMult * driftSpeedMult;

    // 4. Torque curve
    const speedFactor = Math.min(
      1,
      Math.abs(forwardSpeed) / Math.max(1, effectiveMaxSpeed)
    );
    const torqueScale = 1.25 - 0.55 * speedFactor;

    if (this.localPred.isDrifting) {
      const targetDriftSpeed =
        phys.maxSpeed * surfaceMult * phys.driftSpeedRetention;
      if (forwardSpeed < targetDriftSpeed && input.throttle) {
        forwardSpeed += phys.acceleration * 0.85 * torqueScale * dt;
      } else if (forwardSpeed > effectiveMaxSpeed) {
        forwardSpeed = Math.max(
          effectiveMaxSpeed,
          forwardSpeed - phys.friction * 0.7 * dt
        );
      }
    } else if (input.throttle) {
      forwardSpeed += phys.acceleration * boostMult * torqueScale * dt;
    } else if (input.brake) {
      if (forwardSpeed > 0) {
        forwardSpeed -= phys.brakeDeceleration * dt;
      } else {
        forwardSpeed -= phys.acceleration * 0.6 * dt;
      }
    } else {
      if (forwardSpeed > 0) {
        forwardSpeed = Math.max(0, forwardSpeed - phys.friction * dt);
      } else if (forwardSpeed < 0) {
        forwardSpeed = Math.min(0, forwardSpeed + phys.friction * dt);
      }
    }

    if (!onTrack && forwardSpeed > effectiveMaxSpeed) {
      forwardSpeed = Math.max(
        effectiveMaxSpeed,
        forwardSpeed - phys.friction * 2.2 * dt
      );
    }

    forwardSpeed = Math.max(
      -phys.reverseMaxSpeed,
      Math.min(effectiveMaxSpeed, forwardSpeed)
    );

    const rawAccel = dt > 0 ? (forwardSpeed - prevForwardSpeed) / dt : 0;
    this.localPred.accelSignal = lerp(
      this.localPred.accelSignal,
      rawAccel / Math.max(1, phys.acceleration),
      1 - Math.exp(-10 * dt)
    );

    // 5. Speed-sensitive turn rate & high-speed understeer
    const speedRatio = Math.min(1, Math.abs(forwardSpeed) / 110);
    const highSpeedUndersteer = this.localPred.isDrifting
      ? 1
      : 1 - 0.25 * Math.min(1, Math.abs(forwardSpeed) / phys.maxSpeed);
    const turnDir = forwardSpeed >= -5 ? 1 : -1;
    const turnMult = this.localPred.isDrifting ? phys.driftTurnMultiplier : 1;

    this.localPred.angle = normalizeAngle(
      this.localPred.angle +
        this.localPred.steerSmoothed *
          phys.turnRateRad *
          turnMult *
          speedRatio *
          highSpeedUndersteer *
          turnDir *
          dt
    );

    // 6. Recompute basis & apply lateral grip
    fx = Math.cos(this.localPred.angle);
    fy = Math.sin(this.localPred.angle);
    rx = -fy;
    ry = fx;

    const grip =
      (this.localPred.isDrifting ? phys.driftLateralGrip : phys.lateralGrip) *
      (onTrack ? 1 : 0.75);
    lateralSpeed *= Math.exp(-grip * dt);

    this.localPred.vx = fx * forwardSpeed + rx * lateralSpeed;
    this.localPred.vy = fy * forwardSpeed + ry * lateralSpeed;
    this.localPred.speed = forwardSpeed;
    this.localPred.x += this.localPred.vx * dt;
    this.localPred.y += this.localPred.vy * dt;

    // 7. Boost pad prediction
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
        this.localPred.vx = fx * this.localPred.speed + rx * lateralSpeed;
        this.localPred.vy = fy * this.localPred.speed + ry * lateralSpeed;
        this.localPred.isBoosting = true;
        break;
      }
    }

    // 8. Outer barrier bounce + spark burst + camera shake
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
      this.localPred.speed *= 0.65;
      this.localPred.vx *= 0.65;
      this.localPred.vy *= 0.65;
      this.triggerImpact(this.localPred.x, this.localPred.y, 5.5);
    }

    // 9. Vehicle-to-vehicle collision sparks & local push
    const minCarDist = 38;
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
        this.localPred.vx *= 0.88;
        this.localPred.vy *= 0.88;
        this.triggerImpact(
          (this.localPred.x + other.x) * 0.5,
          (this.localPred.y + other.y) * 0.5,
          4.0
        );
      }
    }

    // 10. Drift FX: Skid marks, tire smoke, and sparks
    this.skidAccumulator += dt;
    if (this.localPred.isDrifting && this.skidAccumulator >= 0.025) {
      this.skidAccumulator = 0;
      const rearX = this.localPred.x - fx * 12;
      const rearZ = this.localPred.y - fy * 12;
      const perpX = rx * 10;
      const perpZ = ry * 10;

      this.particles.emitSkidMark(
        rearX + perpX,
        rearZ + perpZ,
        this.localPred.angle
      );
      this.particles.emitSkidMark(
        rearX - perpX,
        rearZ - perpZ,
        this.localPred.angle
      );
      this.particles.emitDriftSparks(
        rearX,
        2.5,
        rearZ,
        this.localPred.driftCharge >= phys.miniTurboThreshold
      );
    }

    this.smokeAccumulator += dt;
    if (
      this.smokeAccumulator >= 0.045 &&
      Math.abs(this.localPred.speed) > 120 &&
      (this.localPred.isDrifting || Math.abs(input.steer) > 0 || !onTrack)
    ) {
      this.smokeAccumulator = 0;
      const backX = this.localPred.x - fx * 16;
      const backZ = this.localPred.y - fy * 16;
      this.particles.emitSmoke(backX, 2, backZ, this.localPred.isDrifting);
    }

    // 11. Gentle reconciliation with authoritative server state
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
        this.localPred.vx = Math.cos(serverLocal.angle) * serverLocal.speed;
        this.localPred.vy = Math.sin(serverLocal.angle) * serverLocal.speed;
        this.localPred.boostFuel = serverLocal.boostFuel;
      } else {
        const blend = 1 - Math.exp(-7.5 * dt);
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
    this.cameraShake = Math.min(8, Math.max(this.cameraShake, shakeAmount));
    this.particles.emitSparks(x, 6, z, 8);
  }

  private snapLocalToServer(): void {
    const serverLocal = this.serverVehicles.get(this.room.sessionId);
    if (!serverLocal) return;
    this.initLocalPrediction(serverLocal);
  }

  private updateVisuals(input: Omit<PlayerInput, 'seq'>, dt: number): void {
    const remoteAlpha = 1 - Math.exp(-14 * dt);
    const weightAlpha = 1 - Math.exp(-9 * dt);

    for (const [id, visual] of this.visuals.entries()) {
      const snap = this.serverVehicles.get(id);
      if (!snap) continue;

      let boosting = false;
      let miniTurbo = false;
      let braking = false;
      let steerVisual = 0;
      let targetSlip = 0;
      let targetPitch = 0;
      let targetRoll = 0;

      if (visual.isLocal && this.localPred.initialized) {
        visual.renderX = this.localPred.x;
        visual.renderZ = this.localPred.y;
        visual.renderAngle = this.localPred.angle;
        visual.renderSpeed = this.localPred.speed;
        miniTurbo = this.localPred.miniTurboRemaining > 0;
        boosting =
          this.localPred.isBoosting ||
          miniTurbo ||
          this.localPred.speed > this.physicsCfg.maxSpeed * 1.05;
        braking = input.brake;
        steerVisual = -this.localPred.steerSmoothed * 0.34;

        if (this.localPred.isDrifting && this.localPred.steerSmoothed !== 0) {
          targetSlip = -this.localPred.steerSmoothed * 0.35;
        }

        const speedNorm = Math.min(
          1,
          Math.abs(this.localPred.speed) / this.physicsCfg.maxSpeed
        );
        targetPitch = THREE.MathUtils.clamp(
          this.localPred.accelSignal * 0.045 + (boosting ? 0.025 : 0),
          -0.06,
          0.07
        );
        targetRoll =
          this.localPred.steerSmoothed *
          speedNorm *
          (this.localPred.isDrifting ? 0.095 : 0.065);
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
        if (snap.isDrifting) {
          targetSlip = 0.25;
        }
      }

      visual.renderSlip = lerp(visual.renderSlip, targetSlip, weightAlpha);
      visual.renderPitch = lerp(visual.renderPitch, targetPitch, weightAlpha);
      visual.renderRoll = lerp(visual.renderRoll, targetRoll, weightAlpha);

      visual.mesh.root.position.set(visual.renderX, 0, visual.renderZ);
      visual.mesh.root.rotation.y = -visual.renderAngle;
      visual.mesh.bodyPivot.rotation.set(
        visual.renderRoll,
        visual.renderSlip,
        visual.renderPitch
      );

      // Spin wheels proportional to speed
      const wheelSpin = (visual.renderSpeed * dt) / 4.2;
      for (const w of visual.mesh.wheels) {
        w.rotation.y += wheelSpin;
      }

      // Steer front wheels
      visual.mesh.frontLeftPivot.rotation.y = steerVisual;
      visual.mesh.frontRightPivot.rotation.y = steerVisual;

      // Brake taillight glow
      visual.mesh.taillightMat.emissiveIntensity = braking ? 2.2 : 0.7;

      // Exhaust flames
      visual.mesh.flameMat.color.setHex(miniTurbo ? 0x38bdf8 : 0xf97316);
      visual.mesh.flameMat.emissive.setHex(miniTurbo ? 0x0ea5e9 : 0xf59e0b);
      for (const flame of visual.mesh.exhaustFlames) {
        flame.visible = boosting;
        if (boosting) {
          const flicker = (miniTurbo ? 1.05 : 0.85) + Math.random() * 0.35;
          flame.scale.set(1, flicker, 1);
        }
      }
    }
  }

  private updateCameraAndShadows(dt: number): void {
    const localVisual = this.visuals.get(this.room.sessionId);
    if (!localVisual) return;

    // Follow player car with directional sun shadow frustum
    this.sunLight.position.set(
      localVisual.renderX + 240,
      380,
      localVisual.renderZ - 160
    );
    this.sunLight.target.position.set(
      localVisual.renderX,
      0,
      localVisual.renderZ
    );
    this.sunLight.target.updateMatrixWorld();

    const fx = Math.cos(localVisual.renderAngle);
    const fz = Math.sin(localVisual.renderAngle);

    const isBoosting =
      this.localPred.isBoosting ||
      this.localPred.miniTurboRemaining > 0 ||
      localVisual.renderSpeed > this.physicsCfg.maxSpeed * 1.05;

    const speedRatio = Math.min(
      1.25,
      Math.abs(localVisual.renderSpeed) / this.physicsCfg.maxSpeed
    );

    const targetFov = 60 + speedRatio * 10 + (isBoosting ? 6 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = lerp(this.camera.fov, targetFov, 1 - Math.exp(-7 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Subtle radial speed lines at top speed / boost
    const highSpeedFrac = Math.max(0, speedRatio - 0.72) / 0.5;
    const targetLinesOpacity = isBoosting
      ? 0.38
      : Math.min(0.24, highSpeedFrac * 0.24);
    this.speedLinesMat.opacity = lerp(
      this.speedLinesMat.opacity,
      targetLinesOpacity,
      1 - Math.exp(-8 * dt)
    );
    if (this.speedLinesMat.opacity > 0.02) {
      this.speedLines.rotation.z += dt * 0.55;
      const pulse = 0.94 + Math.sin(this.elapsedTime * 24) * 0.06;
      this.speedLines.scale.set(pulse, pulse, 1);
    }

    const camDist = 98 + speedRatio * 14 + (isBoosting ? 8 : 0);
    const camHeight = 46 + speedRatio * 4;
    const lookAhead = 72 + speedRatio * 14;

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
      const followAlpha = 1 - Math.exp(-8.5 * dt);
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
    const isDrifting = this.localPred.initialized
      ? this.localPred.isDrifting
      : Boolean(local?.isDrifting);
    const driftCharge = this.localPred.initialized
      ? Math.round(this.localPred.driftCharge)
      : Math.round(local?.driftCharge ?? 0);

    const hud: CarRaceHudState = {
      lap: local?.lap ?? 1,
      totalLaps: this.totalLaps,
      position: this.computeLocalPosition(),
      totalRacers: Math.max(1, this.serverVehicles.size),
      speed: speedToKmh(speedPx, 'car-race'),
      gear: getGear(speedPx, this.physicsCfg.maxSpeed),
      boostFuel: Math.round(boostFuel),
      phase: this.phase,
      countdown: this.countdown,
      isDrifting,
      driftCharge
    };

    const sig = `${hud.lap}|${hud.totalLaps}|${hud.position}|${hud.totalRacers}|${hud.speed}|${hud.gear}|${hud.boostFuel}|${hud.phase}|${hud.countdown}|${hud.isDrifting ? 1 : 0}|${hud.driftCharge}`;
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

    for (const pad of this.boostPads) {
      pad.chevron.scale.set(
        0.25,
        1 + Math.sin(this.elapsedTime * 4) * 0.08,
        1 + Math.sin(this.elapsedTime * 4) * 0.08
      );
    }

    this.updateVisuals(input, dt);
    this.particles.update(dt);
    this.updateCameraAndShadows(dt);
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
    this.trackAssets.dispose();
    this.envRT.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.speedLines.geometry.dispose();
    this.speedLinesMat.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
