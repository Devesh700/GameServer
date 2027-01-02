import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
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
import { createCarMesh3D, type CarMesh3D, type DetachablePartKey } from './carMesh3d';
import { TrafficManager, type TrafficVehicle } from './ai/TrafficManager';
import { SoundEngine } from './audio/SoundEngine';
import { InputManager } from './input/InputManager';
import { ParticleSystem3D } from './particles3d';
import { DebrisPool } from './physics/DebrisPool';
import {
  CAR_SPECS,
  VehiclePhysicsEngine,
  type CarSpec
} from './physics/VehiclePhysics';
import { PoliceAIManager } from './police/PoliceAIManager';
import { ChaseScoreSystem } from './police/ChaseScoreSystem';
import { WantedSystem } from './police/WantedSystem';
import {
  loadGameSettings,
  saveGameSettings,
  type GameSettings
} from './settings';
import {
  buildTrack3D,
  getMapAtmosphere,
  type BoostPadVisual,
  type MapAtmosphere,
  type Track3DAssets
} from './track3d';
import type {
  CameraMode,
  CarRaceCallbacks,
  CarRaceHudState,
  CarRaceMountOptions,
  RadarBlip,
  ServerVehicleSnapshot,
  TouchInputState,
  WeatherMode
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
  steerAngle: number;
  boostFuel: number;
  isBoosting: boolean;
  isDrifting: boolean;
  driftCharge: number;
  miniTurboRemaining: number;
  accelSignal: number;
  pitchRad: number;
  rollRad: number;
  slipAngleRad: number;
  suspensionCompressions: [number, number, number, number];
  absActive: boolean;
  tcsActive: boolean;
  escActive: boolean;
  health: number;
  isWrecked: boolean;
  wreckTimer: number;
}

interface OfflineTrafficCar {
  id: string;
  carId: CarSpec['id'];
  displayName: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  targetSpeed: number;
  waypointIndex: number;
  laneOffset: number;
  lap: number;
  checkpointIndex: number;
  health: number;
  isWrecked: boolean;
  wreckTimer: number;
}

const CAMERA_ORDER: CameraMode[] = ['chase', 'hood', 'bumper', 'overhead'];

const TRAFFIC_NAMES = [
  'Cruiser',
  'Veloce',
  'NightRun',
  'Phantom',
  'Strada',
  'ApexAI',
  'Shadow'
];
const TRAFFIC_COLORS = [
  '#ef4444',
  '#10b981',
  '#eab308',
  '#a855f7',
  '#ec4899',
  '#06b6d4',
  '#f97316'
];

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.6));

    vec3 moonDir = normalize(vec3(0.42, 0.36, -0.83));
    float moonDot = max(0.0, dot(dir, moonDir));
    float moonDisc = smoothstep(0.9982, 0.9991, moonDot);
    float moonHalo = pow(moonDot, 18.0) * 0.42;
    col += vec3(0.75, 0.85, 1.0) * moonHalo + vec3(0.95, 0.98, 1.0) * moonDisc;

    if (dir.y > 0.02) {
      vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.012, uTime * 0.005);
      float density = fbm(cloudUv);
      float cloudMask = smoothstep(0.46, 0.78, density) * smoothstep(0.02, 0.22, dir.y);
      vec3 cloudBase = vec3(0.14, 0.20, 0.32);
      vec3 cloudLit = vec3(0.62, 0.74, 0.92);
      vec3 cloudCol = mix(cloudBase, cloudLit, pow(moonDot, 3.0) * 0.85 + 0.15);
      col = mix(col, cloudCol, cloudMask * 0.72);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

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

function createSkyDome(atmosphere: MapAtmosphere): {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
  };
} {
  const uniforms = {
    uTime: { value: 0 },
    uTopColor: { value: atmosphere.skyTop },
    uHorizonColor: { value: atmosphere.skyHorizon }
  };
  const geo = new THREE.SphereGeometry(3400, 28, 16);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false
  });
  return { mesh: new THREE.Mesh(geo, mat), uniforms };
}

function generateEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  atmosphere: MapAtmosphere
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const { mesh: envSky } = createSkyDome(atmosphere);
  envScene.add(envSky);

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
  envGround.geometry.dispose();
  (envGround.material as THREE.Material).dispose();
  return envRT;
}

function createMotionBlurStreaks(camera: THREE.PerspectiveCamera): {
  lines: THREE.LineSegments;
  material: THREE.LineBasicMaterial;
} {
  const count = 40;
  const positions = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const innerR = 4.4 + (i % 4) * 0.55;
    const outerR = innerR + 2.8 + (i % 3) * 1.1;
    const idx = i * 6;
    positions[idx] = Math.cos(a) * innerR;
    positions[idx + 1] = Math.sin(a) * innerR * 0.62;
    positions[idx + 2] = -11;
    positions[idx + 3] = Math.cos(a) * outerR;
    positions[idx + 4] = Math.sin(a) * outerR * 0.62;
    positions[idx + 5] = -14.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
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
  private readonly carId: CarSpec['id'];
  private weather: WeatherMode;
  private readonly physicsCfg = VEHICLE_PHYSICS['car-race'];

  private readonly container: HTMLElement;
  private readonly room: Room | null;
  private readonly isOfflineFreeRoam: boolean;
  private readonly localSessionId: string;
  private readonly touchInputRef?: { current: TouchInputState };
  private readonly callbacks?: CarRaceCallbacks;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private envRT: THREE.WebGLRenderTarget;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly skyDome: THREE.Mesh;
  private readonly skyUniforms: {
    uTime: { value: number };
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
  };
  private readonly trackAssets: Track3DAssets;
  private readonly particles: ParticleSystem3D;
  private readonly debrisPool: DebrisPool;
  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly tmpWorldQuat = new THREE.Quaternion();
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private useBloom = true;
  private planarReflector: Reflector | null = null;
  private readonly boostPads: BoostPadVisual[];
  private readonly speedLines: THREE.LineSegments;
  private readonly speedLinesMat: THREE.LineBasicMaterial;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly resizeObserver: ResizeObserver;
  private settings: GameSettings;
  private readonly inputManager: InputManager;
  private readonly physicsEngine: VehiclePhysicsEngine;
  private readonly soundEngine: SoundEngine;

  private readonly serverVehicles = new Map<string, ServerVehicleSnapshot>();
  private readonly visuals = new Map<string, VehicleVisualState>();
  private trafficManager: TrafficManager | null = null;
  private readonly wantedSystem = new WantedSystem();
  private readonly policeAI: PoliceAIManager;
  private readonly chaseScore = new ChaseScoreSystem();
  private evadeProgress = 0;
  private bustProgress = 0;
  private isBusted = false;
  private radioChatter: string | null = null;
  private spikeSlowTimer = 0;
  private readonly pendingInputs: PlayerInput[] = [];
  private readonly predictionHistory: Array<{
    seq: number;
    timestamp: number;
    x: number;
    y: number;
    angle: number;
  }> = [];
  private reconcileOffsetX = 0;
  private reconcileOffsetY = 0;
  private reconcileOffsetAngle = 0;
  private readonly remoteBuffers = new Map<
    string,
    Array<{ t: number; x: number; y: number; angle: number; speed: number }>
  >();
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
    steerAngle: 0,
    boostFuel: 100,
    isBoosting: false,
    isDrifting: false,
    driftCharge: 0,
    miniTurboRemaining: 0,
    accelSignal: 0,
    pitchRad: 0,
    rollRad: 0,
    slipAngleRad: 0,
    suspensionCompressions: [0.35, 0.35, 0.35, 0.35],
    absActive: false,
    tcsActive: false,
    escActive: false,
    health: 100,
    isWrecked: false,
    wreckTimer: 0
  };

  private phase: RoomPhase = 'waiting';
  private countdown = 0;
  private totalLaps = LAPS_TO_WIN;
  private offlineLap = 1;
  private offlineCheckpointIndex = 0;

  private cameraMode: CameraMode = 'chase';
  private orbitYaw = 0;
  private orbitPitch = 0;
  private isOrbitDragging = false;
  private orbitPointerId: number | null = null;
  private orbitLastX = 0;
  private orbitLastY = 0;
  private lastOrbitInteractTime = 0;

  private inputSeq = 0;
  private lastSentInputAt = 0;
  private lastSentInputKey = '';

  private lastHudEmitAt = 0;
  private lastHudSignature = '';

  private cameraShake = 0;
  private slowMoTimer = 0;
  private isPortrait = false;
  private lowFpsTimer = 0;
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;
  private isTabPaused = false;
  private readonly camPos = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();
  private readonly desiredPosVec = new THREE.Vector3();
  private readonly desiredTargetVec = new THREE.Vector3();
  private readonly radarBlipsBuf: RadarBlip[] = [];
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
    this.isOfflineFreeRoam = options.room === null;
    this.localSessionId = options.room?.sessionId ?? 'local-freeroam';
    this.touchInputRef = options.touchInputRef;
    this.callbacks = options.callbacks;

    const stateObj = (this.room?.state ?? {}) as Record<string, unknown>;
    this.mapId =
      options.mapId ??
      (stateObj.mapId as MapId | undefined) ??
      'coastal-highway';
    this.mode =
      options.mode ?? (stateObj.mode as GameMode | undefined) ?? 'circuit';
    this.carId = options.carId ?? 'sports';
    this.weather = options.weather ?? 'night';
    this.totalLaps =
      typeof stateObj.totalLaps === 'number'
        ? stateObj.totalLaps
        : this.mode === 'sprint'
          ? 1
          : LAPS_TO_WIN;
    this.track = getTrackConfig(this.mapId, 'car-race');

    const width = this.container.clientWidth || 1280;
    const height = this.container.clientHeight || 720;
    this.isPortrait =
      window.matchMedia('(orientation: portrait)').matches || height > width;

    // WebGL Renderer with ACES Filmic Tone Mapping & PCF Soft Shadows
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // Build 3D Track & Weather Atmosphere
    this.trackAssets = buildTrack3D(this.track, this.mapId, this.weather);
    const atm = this.trackAssets.atmosphere;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(atm.fogColor);
    this.scene.fog = new THREE.Fog(atm.fogColor, atm.fogNear, atm.fogFar);

    // Environment Reflections (PMREMGenerator)
    this.envRT = generateEnvironmentMap(this.renderer, atm);
    this.scene.environment = this.envRT.texture;

    const sky = createSkyDome(atm);
    this.skyDome = sky.mesh;
    this.skyUniforms = sky.uniforms;
    this.skyDome.position.set(
      this.track.worldWidth / 2,
      0,
      this.track.worldHeight / 2
    );
    this.scene.add(this.skyDome);

    // Chase Camera + Radial Motion Blur Streaks + Pooled Rain Streaks
    this.camera = new THREE.PerspectiveCamera(60, width / height, 1, 4800);
    const spawn = this.track.spawnPoints[0];
    this.camera.position.set(spawn.x - 105, 50, spawn.y);
    this.camera.lookAt(spawn.x + 60, 8, spawn.y);
    this.scene.add(this.camera);

    const sl = createMotionBlurStreaks(this.camera);
    this.speedLines = sl.lines;
    this.speedLinesMat = sl.material;

    const rainCount = 320;
    this.rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 260;
      const ry = (Math.random() - 0.5) * 140;
      const rz = -8 - Math.random() * 210;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 1.1;
      this.rainPositions[idx + 4] = ry - 8.5;
      this.rainPositions[idx + 5] = rz + 2.4;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.rainPositions, 3)
    );
    this.rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.42
      })
    );
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = this.weather === 'rain';
    this.camera.add(this.rainLines);

    // Atmosphere Lighting + Shadow-Casting Directional Light
    this.hemiLight = new THREE.HemisphereLight(atm.hemiSky, atm.hemiGround, 0.85);
    this.scene.add(this.hemiLight);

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
    this.debrisPool = new DebrisPool(this.scene);
    this.policeAI = new PoliceAIManager(this.scene, this.track);

    // Modular Settings, Unified Input (Keyboard/Gamepad/Touch/Gyro) & Cannon-es Physics
    this.settings = loadGameSettings();
    this.inputManager = new InputManager({
      touchInputRef: this.touchInputRef,
      settings: this.settings,
      onCameraCycle: () => this.cycleCamera()
    });
    this.physicsEngine = new VehiclePhysicsEngine(
      this.carId,
      this.settings,
      this.physicsCfg
    );
    this.soundEngine = new SoundEngine();

    // Unlock Web Audio on first user gesture
    window.addEventListener('pointerdown', this.handleAudioUnlock, { once: true });
    window.addEventListener('keydown', this.handleAudioUnlock, { once: true });
    window.addEventListener('orientationchange', this.handleOrientationResize);
    window.addEventListener('resize', this.handleOrientationResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    // Camera Orbit & Resize listeners
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('dblclick', this.handleDoubleClick);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // HDR Bloom Post-Processing Pipeline (Medium/High quality)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.34,
      0.42,
      0.86
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Planar Reflection Plane (High quality wet/coastal roads)
    if (
      this.mapId === 'coastal-highway' ||
      this.mapId === 'metro-open-world' ||
      this.weather === 'rain'
    ) {
      this.planarReflector = new Reflector(
        new THREE.PlaneGeometry(this.track.worldWidth, this.track.worldHeight),
        {
          clipBias: 0.003,
          textureWidth: Math.floor(width * 0.5),
          textureHeight: Math.floor(height * 0.5),
          color: 0x334155
        }
      );
      this.planarReflector.rotation.x = -Math.PI / 2;
      this.planarReflector.position.set(
        this.track.worldWidth / 2,
        0.025,
        this.track.worldHeight / 2
      );
      this.scene.add(this.planarReflector);
    }

    this.applyGraphicsQuality();

    // Expose camera & settings controls to React HUD
    this.callbacks?.onReady?.({
      cycleCamera: () => this.cycleCamera(),
      setCameraMode: (mode: CameraMode) => this.setCameraMode(mode),
      setWeather: (weather: WeatherMode) => this.setWeather(weather),
      getSettings: () => ({ ...this.settings }),
      updateSettings: (patch: Partial<GameSettings>) => this.updateSettings(patch),
      setMuted: (muted: boolean) => this.soundEngine.setMuted(muted),
      restartPursuit: () => this.restartPursuit(),
      calibrateGyro: () => this.inputManager.calibrateGyro()
    });

    // Initialize either Offline Free Roam OR Colyseus room sync
    if (this.isOfflineFreeRoam) {
      this.initOfflineFreeRoam();
    } else if (this.room) {
      this.bindRoomEvents();
      if (this.room.state) {
        this.syncFromRoomState(this.room.state as Record<string, unknown>);
      }
    }

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  cycleCamera(): CameraMode {
    const idx = CAMERA_ORDER.indexOf(this.cameraMode);
    const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    this.setCameraMode(next);
    return next;
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.camInitialized = false;
    this.callbacks?.onCameraModeChange?.(mode);
    this.emitHud(true);
  }

  private readonly handleAudioUnlock = (): void => {
    this.soundEngine.unlock();
  };

  restartPursuit(): void {
    this.wantedSystem.reset();
    this.policeAI.resetPursuit();
    this.chaseScore.reset();
    this.evadeProgress = 0;
    this.bustProgress = 0;
    this.isBusted = false;
    this.radioChatter = null;
    this.spikeSlowTimer = 0;
    this.soundEngine.setSiren(false);

    if (this.mode === 'police-chase') {
      this.wantedSystem.addCrime('reckless', 'POLICE PURSUIT ACTIVE', 30, 0.1);
    }

    const spawn = this.track.spawnPoints[0];
    this.localPred.health = 100;
    this.localPred.isWrecked = false;
    this.localPred.x = spawn.x;
    this.localPred.y = spawn.y;
    this.localPred.angle = spawn.angle;
    this.localPred.speed = 0;
    this.localPred.vx = 0;
    this.localPred.vy = 0;
    this.physicsEngine.resetPose(spawn.x, spawn.y, spawn.angle, 0);
    this.emitHud(true);
  }

  setWeather(weather: WeatherMode): void {
    this.weather = weather;
    const atm = getMapAtmosphere(this.mapId, weather);
    this.scene.background = new THREE.Color(atm.fogColor);
    this.scene.fog = new THREE.Fog(atm.fogColor, atm.fogNear, atm.fogFar);
    this.skyUniforms.uTopColor.value.copy(atm.skyTop);
    this.skyUniforms.uHorizonColor.value.copy(atm.skyHorizon);
    this.hemiLight.color.setHex(atm.hemiSky);
    this.hemiLight.groundColor.setHex(atm.hemiGround);
    this.sunLight.color.setHex(atm.sunColor);
    this.sunLight.intensity = atm.sunIntensity;

    const prevEnvRT = this.envRT;
    this.envRT = generateEnvironmentMap(this.renderer, atm);
    this.scene.environment = this.envRT.texture;
    prevEnvRT.dispose();

    const isRain = weather === 'rain';
    this.rainLines.visible = isRain;
    this.trackAssets.asphaltMat.roughness = isRain ? 0.18 : 0.68;
    this.trackAssets.asphaltMat.metalness = isRain ? 0.32 : 0.14;
    this.trackAssets.asphaltMat.clearcoat = isRain ? 0.96 : 0.08;
    this.trackAssets.asphaltMat.envMapIntensity = isRain ? 1.75 : 0.85;
    this.trackAssets.streetLampMat.emissiveIntensity = atm.lampIntensity;
    if (this.trackAssets.waterMat) {
      this.trackAssets.waterMat.color.setHex(
        weather === 'day' ? 0x0e5a8a : 0x0f2d44
      );
    }
    if (this.planarReflector) {
      this.planarReflector.visible =
        this.settings.graphicsQuality === 'high' &&
        (isRain || this.mapId === 'coastal-highway' || this.mapId === 'metro-open-world');
    }
    this.emitHud(true);
  }

  updateSettings(patch: Partial<GameSettings>): GameSettings {
    this.settings = { ...this.settings, ...patch };
    saveGameSettings(this.settings);
    this.inputManager.updateSettings(this.settings);
    this.physicsEngine.setSettings(this.settings);
    if (patch.graphicsQuality) {
      this.applyGraphicsQuality();
    }
    return { ...this.settings };
  }

  private readonly handleVisibilityChange = (): void => {
    if (this.isDestroyed) return;
    if (document.hidden) {
      this.isTabPaused = true;
      cancelAnimationFrame(this.rafId);
      this.soundEngine.setMuted(true);
    } else {
      this.isTabPaused = false;
      this.lastFrameTime = performance.now();
      this.soundEngine.setMuted(false);
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private applyGraphicsQuality(): void {
    const q = this.settings.graphicsQuality;
    const isMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 1024);
    const maxDpr =
      q === 'high'
        ? isMobile
          ? 1.5
          : 2
        : q === 'medium'
          ? isMobile
            ? 1.25
            : 1.5
          : 0.9;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    const enableShadows = q !== 'low';
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    const targetShadowSize = q === 'high' ? 2048 : 1024;
    if (this.sunLight.shadow.mapSize.width !== targetShadowSize) {
      this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    const atm = getMapAtmosphere(this.mapId, this.weather);
    const farScale = q === 'high' ? 1.0 : q === 'medium' ? 0.78 : 0.55;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = atm.fogNear * farScale;
      this.scene.fog.far = atm.fogFar * farScale;
    }

    this.policeAI.setQualityCap(q === 'low' ? 5 : q === 'medium' ? 8 : 10);
    this.useBloom = q !== 'low';
    if (this.planarReflector) {
      this.planarReflector.visible =
        q === 'high' &&
        (this.weather === 'rain' ||
          this.mapId === 'coastal-highway' ||
          this.mapId === 'metro-open-world');
    }

    // Reduce visible traffic density on low quality
    if (this.trafficManager) {
      const maxTraffic = q === 'low' ? 3 : q === 'medium' ? 5 : 7;
      this.trafficManager.vehicles.forEach((v, idx) => {
        const vis = this.visuals.get(v.id);
        if (vis) vis.mesh.root.visible = idx < maxTraffic;
      });
    }
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.isOrbitDragging = true;
    this.orbitPointerId = e.pointerId;
    this.orbitLastX = e.clientX;
    this.orbitLastY = e.clientY;
    this.lastOrbitInteractTime = this.elapsedTime;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.isOrbitDragging || e.pointerId !== this.orbitPointerId) return;
    const dx = e.clientX - this.orbitLastX;
    const dy = e.clientY - this.orbitLastY;
    this.orbitLastX = e.clientX;
    this.orbitLastY = e.clientY;
    this.lastOrbitInteractTime = this.elapsedTime;

    this.orbitYaw = normalizeAngle(this.orbitYaw - dx * 0.0065);
    this.orbitPitch = THREE.MathUtils.clamp(
      this.orbitPitch + dy * 0.0045,
      -0.25,
      0.65
    );
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.orbitPointerId) {
      this.isOrbitDragging = false;
      this.orbitPointerId = null;
    }
  };

  private readonly handleDoubleClick = (): void => {
    this.orbitYaw = 0;
    this.orbitPitch = 0;
  };

  private getTrafficCar(id: string): TrafficVehicle | undefined {
    return this.trafficManager?.vehicles.find((t) => t.id === id);
  }

  private initOfflineFreeRoam(): void {
    this.phase = 'racing';
    this.countdown = 0;

    const spawn = this.track.spawnPoints[0];
    const localSnap: ServerVehicleSnapshot = {
      sessionId: this.localSessionId,
      displayName: 'You',
      x: spawn.x,
      y: spawn.y,
      angle: spawn.angle,
      speed: 0,
      lap: 1,
      checkpointIndex: 0,
      boostFuel: 100,
      isBot: false,
      isReady: true,
      finished: false,
      finishTimeMs: 0,
      vehicleColor: '#3b82f6',
      lastProcessedSeq: 0
    };
    this.serverVehicles.set(this.localSessionId, localSnap);
    this.spawnVisual(localSnap, true);
    this.initLocalPrediction(localSnap);

    const trafficCount =
      this.mapId === 'metro-open-world' || this.track.worldWidth >= 4000 ? 18 : 12;
    this.trafficManager = new TrafficManager(this.track, trafficCount);
    for (const car of this.trafficManager.vehicles) {
      const snap: ServerVehicleSnapshot = {
        sessionId: car.id,
        displayName: car.displayName,
        x: car.x,
        y: car.y,
        angle: car.angle,
        speed: car.speed,
        lap: 1,
        checkpointIndex: 0,
        boostFuel: 100,
        isBot: true,
        isReady: true,
        finished: false,
        finishTimeMs: 0,
        vehicleColor: car.color,
        lastProcessedSeq: 0
      };
      this.serverVehicles.set(car.id, snap);
      this.spawnVisual(snap, false, car.carId);
    }

    if (this.mode === 'police-chase') {
      this.wantedSystem.addCrime('reckless', 'POLICE PURSUIT ACTIVE', 30, 0.1);
    }

    this.callbacks?.onRaceStart?.();
    this.emitHud(true);
  }

  private spawnVisual(
    snap: ServerVehicleSnapshot,
    isLocal: boolean,
    carClass: CarSpec['id'] = isLocal ? this.carId : 'sports'
  ): void {
    const mesh = createCarMesh3D(
      snap.displayName,
      snap.vehicleColor,
      isLocal,
      carClass
    );
    mesh.root.position.set(snap.x, 0, snap.y);
    mesh.root.rotation.y = -snap.angle;
    this.scene.add(mesh.root);

    this.visuals.set(snap.sessionId, {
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

  private readonly handleOrientationResize = (): void => {
    setTimeout(() => this.handleResize(), 60);
  };

  private handleResize(): void {
    if (this.isDestroyed) return;
    const width = this.container.clientWidth || 1280;
    const height = this.container.clientHeight || 720;
    this.isPortrait =
      window.matchMedia('(orientation: portrait)').matches || height > width;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  private bindRoomEvents(): void {
    if (!this.room) return;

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
        this.spawnVisual(snap, id === this.localSessionId);
      }

      if (id === this.localSessionId) {
        // Prune acknowledged inputs and reconcile against matching prediction history
        while (
          this.pendingInputs.length > 0 &&
          this.pendingInputs[0].seq <= snap.lastProcessedSeq
        ) {
          this.pendingInputs.shift();
        }

        let matchedHist:
          | { seq: number; timestamp: number; x: number; y: number; angle: number }
          | undefined;
        while (
          this.predictionHistory.length > 0 &&
          this.predictionHistory[0].seq <= snap.lastProcessedSeq
        ) {
          const item = this.predictionHistory.shift()!;
          if (item.seq === snap.lastProcessedSeq) {
            matchedHist = item;
          }
        }

        const phaseReset =
          (prevPhase === 'finished' || prevPhase === 'racing') &&
          (nextPhase === 'waiting' || nextPhase === 'countdown');
        if (!this.localPred.initialized || phaseReset) {
          this.initLocalPrediction(snap);
        } else if (matchedHist && !this.isOfflineFreeRoam) {
          const errX = snap.x - matchedHist.x;
          const errY = snap.y - matchedHist.y;
          const errDist = Math.hypot(errX, errY);
          if (errDist > 850) {
            this.initLocalPrediction(snap);
          } else if (errDist > 16) {
            this.reconcileOffsetX = errX;
            this.reconcileOffsetY = errY;
            this.reconcileOffsetAngle = normalizeAngle(snap.angle - matchedHist.angle);
          }
        }
      } else {
        let buf = this.remoteBuffers.get(id);
        if (!buf) {
          buf = [];
          this.remoteBuffers.set(id, buf);
        }
        buf.push({
          t: performance.now(),
          x: snap.x,
          y: snap.y,
          angle: snap.angle,
          speed: snap.speed
        });
        if (buf.length > 12) {
          buf.shift();
        }
      }
    });

    for (const [id, visual] of this.visuals.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(visual.mesh.root);
        visual.mesh.dispose();
        this.visuals.delete(id);
        this.serverVehicles.delete(id);
        this.remoteBuffers.delete(id);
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
    this.localPred.steerAngle = 0;
    this.localPred.boostFuel = snap.boostFuel;
    this.localPred.isBoosting = false;
    this.localPred.isDrifting = false;
    this.localPred.driftCharge = 0;
    this.localPred.miniTurboRemaining = 0;
    this.localPred.accelSignal = 0;
    this.localPred.pitchRad = 0;
    this.localPred.rollRad = 0;
    this.localPred.slipAngleRad = 0;
    this.localPred.absActive = false;
    this.localPred.tcsActive = false;
    this.localPred.escActive = false;
    this.pendingInputs.length = 0;
    this.predictionHistory.length = 0;
    this.reconcileOffsetX = 0;
    this.reconcileOffsetY = 0;
    this.reconcileOffsetAngle = 0;
    this.physicsEngine.resetPose(snap.x, snap.y, snap.angle, snap.speed);
  }

  private sampleInput(dt = 0.016): Omit<PlayerInput, 'seq'> {
    return this.inputManager.sample(dt, this.localPred.slipAngleRad);
  }

  private maybeSendInput(
    time: number,
    input: Omit<PlayerInput, 'seq'>
  ): void {
    if (!this.room) return;
    const steerRounded = Math.round(input.steer * 100) / 100;
    const key = `${input.throttle ? 1 : 0}${input.brake ? 1 : 0}${steerRounded}${input.boost ? 1 : 0}${input.drift ? 1 : 0}`;
    const changed = key !== this.lastSentInputKey;
    const intervalElapsed = time - this.lastSentInputAt >= 40; // 25Hz throttle

    if (!changed && !intervalElapsed) {
      return;
    }

    this.inputSeq += 1;
    this.lastSentInputAt = time;
    this.lastSentInputKey = key;

    const ts = Math.round(time);
    const packet: PlayerInput = {
      seq: this.inputSeq,
      timestamp: ts,
      ...input,
      steer: steerRounded
    };
    this.pendingInputs.push(packet);
    if (this.pendingInputs.length > 90) {
      this.pendingInputs.shift();
    }

    this.predictionHistory.push({
      seq: this.inputSeq,
      timestamp: ts,
      x: this.localPred.x,
      y: this.localPred.y,
      angle: this.localPred.angle
    });
    if (this.predictionHistory.length > 90) {
      this.predictionHistory.shift();
    }

    const flags =
      (input.throttle ? 1 : 0) |
      (input.brake ? 2 : 0) |
      (input.boost ? 4 : 0) |
      (input.drift ? 8 : 0);
    // Compact array payload [seq, timestamp, flags, steerInt]
    this.room.send('input', [
      this.inputSeq,
      ts,
      flags,
      Math.round(steerRounded * 1000)
    ]);
  }

  private isOnTrack(x: number, y: number): boolean {
    if (this.mapId === 'city-circuit' || this.mapId === 'metro-open-world') {
      const isMetro =
        this.mapId === 'metro-open-world' || this.track.worldWidth >= 4000;
      const xs = isMetro ? [1200, 2400, 3600] : [780, 1520];
      const zs = isMetro ? [1200, 2400, 3600] : [680, 1180];
      const halfAve = 64;
      for (const ax of xs) {
        if (Math.abs(x - ax) <= halfAve) return true;
      }
      for (const az of zs) {
        if (Math.abs(y - az) <= halfAve) return true;
      }
    }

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

  private stepOfflineTraffic(dt: number): void {
    if (!this.trafficManager) return;
    this.trafficManager.update(
      dt,
      {
        x: this.localPred.x,
        y: this.localPred.y,
        vx: this.localPred.vx,
        vy: this.localPred.vy,
        speed: this.localPred.speed
      },
      this.trackAssets.trafficLights,
      (x, z) => this.particles.emitSmoke(x, 4, z, true)
    );

    for (const car of this.trafficManager.vehicles) {
      const snap = this.serverVehicles.get(car.id);
      if (snap) {
        snap.x = car.x;
        snap.y = car.y;
        snap.angle = car.angle;
        snap.speed = car.speed;
      }
    }
  }

  private stepLocalPrediction(
    input: Omit<PlayerInput, 'seq'>,
    dt: number
  ): void {
    const serverLocal = this.serverVehicles.get(this.localSessionId);
    if (!this.localPred.initialized) {
      if (!serverLocal) return;
      this.initLocalPrediction(serverLocal);
    }

    if (!this.isOfflineFreeRoam && serverLocal?.finished) {
      this.snapLocalToServer();
      return;
    }

    const phys = this.physicsCfg;
    const onTrack = this.isOnTrack(this.localPred.x, this.localPred.y);
    this.physicsEngine.setSurfaceState(onTrack, this.weather === 'rain' ? 1 : 0);

    const prevSpeed = this.localPred.speed;
    const wasDrifting = this.localPred.isDrifting;
    const prevDriftCharge = this.localPred.driftCharge;

    const out = this.physicsEngine.step(dt, input);
    this.localPred.x = out.x;
    this.localPred.y = out.y;
    this.localPred.vx = out.vx;
    this.localPred.vy = out.vy;
    this.localPred.angle = out.angle;
    this.localPred.speed = out.speed;
    this.localPred.steerSmoothed = input.steer;
    this.localPred.steerAngle = out.steerAngle;
    this.localPred.boostFuel = out.boostFuel;
    this.localPred.isBoosting = out.isBoosting;
    this.localPred.isDrifting = out.isDrifting;
    this.localPred.driftCharge = out.driftCharge;
    this.localPred.pitchRad = out.pitchRad;
    this.localPred.rollRad = out.rollRad;
    this.localPred.slipAngleRad = out.slipAngleRad;
    this.localPred.suspensionCompressions = out.suspensionCompressions;
    this.localPred.absActive = out.absActive;
    this.localPred.tcsActive = out.tcsActive;
    this.localPred.escActive = out.escActive;

    // Damage slows max speed and triggers engine smoke when health < 45%
    if (this.localPred.isWrecked) {
      this.localPred.speed *= Math.exp(-3.0 * dt);
      this.localPred.vx *= Math.exp(-3.0 * dt);
      this.localPred.vy *= Math.exp(-3.0 * dt);
      this.localPred.wreckTimer -= dt;
      if (Math.random() < 0.4) {
        this.particles.emitSmoke(this.localPred.x, 4.5, this.localPred.y, true);
      }
      if (this.isOfflineFreeRoam && this.localPred.wreckTimer <= 0) {
        const spawn = this.track.spawnPoints[0];
        this.localPred.health = 100;
        this.localPred.isWrecked = false;
        this.visuals.get(this.localSessionId)?.mesh.resetParts();
        this.physicsEngine.resetPose(spawn.x, spawn.y, spawn.angle, 0);
        this.localPred.x = spawn.x;
        this.localPred.y = spawn.y;
        this.localPred.angle = spawn.angle;
        this.localPred.speed = 0;
        this.localPred.vx = 0;
        this.localPred.vy = 0;
      }
    } else {
      const dmgSpeedFactor = 0.52 + 0.48 * (this.localPred.health / 100);
      const maxAllowed = phys.maxSpeed * CAR_SPECS[this.carId].maxSpeedScale * 1.28 * dmgSpeedFactor;
      if (Math.abs(this.localPred.speed) > maxAllowed) {
        const clampRatio = maxAllowed / Math.abs(this.localPred.speed);
        this.localPred.speed *= clampRatio;
        this.localPred.vx *= clampRatio;
        this.localPred.vy *= clampRatio;
        this.physicsEngine.setPositionVelocity(
          this.localPred.x,
          this.localPred.y,
          this.localPred.vx,
          this.localPred.vy,
          this.localPred.angle
        );
      }
      if (this.localPred.health < 45 && Math.random() < (this.localPred.health < 20 ? 0.38 : 0.16)) {
        const hoodX = this.localPred.x + Math.cos(this.localPred.angle) * 14;
        const hoodZ = this.localPred.y + Math.sin(this.localPred.angle) * 14;
        this.particles.emitSmoke(hoodX, 5.5, hoodZ, this.localPred.health < 20);
      }
    }

    if (wasDrifting && !out.isDrifting && prevDriftCharge >= phys.miniTurboThreshold) {
      this.localPred.miniTurboRemaining = 0.9;
    } else if (this.localPred.miniTurboRemaining > 0) {
      this.localPred.miniTurboRemaining = Math.max(
        0,
        this.localPred.miniTurboRemaining - dt
      );
    }

    const rawAccel = dt > 0 ? (out.speed - prevSpeed) / dt : 0;
    this.localPred.accelSignal = lerp(
      this.localPred.accelSignal,
      rawAccel / Math.max(1, phys.acceleration),
      1 - Math.exp(-10 * dt)
    );

    const fx = Math.cos(this.localPred.angle);
    const fy = Math.sin(this.localPred.angle);
    const rx = -fy;
    const ry = fx;
    const lateralSpeed = this.localPred.vx * rx + this.localPred.vy * ry;

    // 7. Boost pad prediction
    const vehicleRadius = 18;
    for (const pad of this.track.boostPads) {
      const dx = this.localPred.x - pad.x;
      const dy = this.localPred.y - pad.y;
      const hitRadius = pad.radius + vehicleRadius;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        this.physicsEngine.addBoostFuel(35);
        this.localPred.boostFuel = this.physicsEngine.getBoostFuel();
        this.localPred.speed = Math.max(
          this.localPred.speed,
          phys.maxSpeed * phys.boostMultiplier
        );
        this.localPred.vx = fx * this.localPred.speed + rx * lateralSpeed;
        this.localPred.vy = fy * this.localPred.speed + ry * lateralSpeed;
        this.physicsEngine.setPositionVelocity(
          this.localPred.x,
          this.localPred.y,
          this.localPred.vx,
          this.localPred.vy,
          this.localPred.angle
        );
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

    if (hitBarrier && Math.abs(this.localPred.speed) > 80) {
      const impactForce = Math.abs(this.localPred.speed);
      this.localPred.speed *= 0.65;
      this.localPred.vx *= 0.65;
      this.localPred.vy *= 0.65;
      this.triggerImpact(this.localPred.x, this.localPred.y, 6.0, impactForce);
      this.applyCrashDamage(
        this.localSessionId,
        'front',
        impactForce,
        this.localPred.vx,
        this.localPred.vy
      );
      if (this.isOfflineFreeRoam && impactForce > 110) {
        this.wantedSystem.addCrime('hit_barrier', 'PROPERTY DAMAGE (BARRIER)', 20, 5.0);
      }
    }
    if (hitBarrier) {
      this.physicsEngine.setPositionVelocity(
        this.localPred.x,
        this.localPred.y,
        this.localPred.vx,
        this.localPred.vy,
        this.localPred.angle
      );
    }

    // 9. Mass-Based Car-to-Car Elastic Collision Physics + Damage Model
    const minCarDist = 38;
    const restitution = 0.68;
    const myMass = CAR_SPECS[this.carId].massKg;
    for (const [id, other] of this.serverVehicles.entries()) {
      if (id === this.localSessionId) continue;
      const dx = this.localPred.x - other.x;
      const dy = this.localPred.y - other.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001 && dist < minCarDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minCarDist - dist) * 0.55;
        this.localPred.x += nx * overlap;
        this.localPred.y += ny * overlap;

        const traffic = this.isOfflineFreeRoam ? this.getTrafficCar(id) : undefined;
        const otherMass = traffic ? CAR_SPECS[traffic.carId].massKg : 1450;
        const invMassA = 1 / myMass;
        const invMassB = 1 / otherMass;

        const ovx = Math.cos(other.angle) * other.speed;
        const ovy = Math.sin(other.angle) * other.speed;
        const relVn =
          (this.localPred.vx - ovx) * nx + (this.localPred.vy - ovy) * ny;

        if (relVn < 0) {
          const j = (-(1 + restitution) * relVn) / (invMassA + invMassB);
          this.localPred.vx += j * invMassA * nx;
          this.localPred.vy += j * invMassA * ny;
          this.localPred.speed =
            (this.localPred.vx * fx + this.localPred.vy * fy) * 0.9;
          this.localPred.vx *= 0.9;
          this.localPred.vy *= 0.9;

          const impactForce = Math.abs(relVn) * (otherMass / 1400);
          if (this.isOfflineFreeRoam && impactForce > 45) {
            this.wantedSystem.addCrime('hit_civilian', 'HIT CIVILIAN VEHICLE', 45, 3.5);
          }
          if (this.isOfflineFreeRoam && impactForce > 60) {
            const dmg = (impactForce - 60) * 0.14;
            this.localPred.health = Math.max(0, this.localPred.health - dmg);
            if (this.localPred.health <= 0 && !this.localPred.isWrecked) {
              this.localPred.isWrecked = true;
              this.localPred.wreckTimer = 8.0;
            }
          }

          if (traffic) {
            traffic.x -= nx * overlap;
            traffic.y -= ny * overlap;
            traffic.vx -= j * invMassB * nx;
            traffic.vy -= j * invMassB * ny;
            traffic.speed *= 0.78;
            if (impactForce > 55) {
              traffic.health = Math.max(0, traffic.health - (impactForce - 55) * 0.22);
              if (traffic.health <= 0 && !traffic.isWrecked) {
                traffic.isWrecked = true;
                traffic.wreckTimer = 8.0;
              }
            }
          }

          const hitX = (this.localPred.x + other.x) * 0.5;
          const hitZ = (this.localPred.y + other.y) * 0.5;
          this.triggerImpact(hitX, hitZ, Math.min(8.5, 3 + impactForce * 0.02), impactForce);
          this.particles.emitSmoke(hitX, 3, hitZ, true);

          // Determine impacted zone relative to local car orientation
          const relX = other.x - this.localPred.x;
          const relY = other.y - this.localPred.y;
          const localForward = relX * fx + relY * fy;
          const localSide = relX * rx + relY * ry;
          const zone: 'front' | 'rear' | 'left' | 'right' =
            Math.abs(localForward) >= Math.abs(localSide)
              ? localForward >= 0
                ? 'front'
                : 'rear'
              : localSide >= 0
                ? 'right'
                : 'left';
          this.applyCrashDamage(
            this.localSessionId,
            zone,
            impactForce,
            this.localPred.vx,
            this.localPred.vy
          );
          this.applyCrashDamage(id, 'front', impactForce, ovx, ovy);
        }

        this.physicsEngine.setPositionVelocity(
          this.localPred.x,
          this.localPred.y,
          this.localPred.vx,
          this.localPred.vy,
          this.localPred.angle
        );
      }
    }

    // Offline checkpoint/lap counter
    if (this.isOfflineFreeRoam && this.track.checkpoints.length > 0) {
      const cp = this.track.checkpoints[this.offlineCheckpointIndex];
      if (cp) {
        const margin = 30;
        if (
          Math.abs(this.localPred.x - cp.x) <= cp.width / 2 + margin &&
          Math.abs(this.localPred.y - cp.y) <= cp.height / 2 + margin
        ) {
          this.offlineCheckpointIndex += 1;
          if (this.offlineCheckpointIndex >= this.track.checkpoints.length) {
            this.offlineCheckpointIndex = 0;
            this.offlineLap += 1;
          }
        }
      }
    }

    // 10. Twin Skid Marks, GPU Tire Smoke & Drift Sparks
    const isHardBraking = input.brake && Math.abs(this.localPred.speed) > 130;
    this.skidAccumulator += dt;
    if (
      (this.localPred.isDrifting || isHardBraking) &&
      this.skidAccumulator >= 0.022
    ) {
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
      if (this.localPred.isDrifting) {
        this.particles.emitDriftSparks(
          rearX,
          2.5,
          rearZ,
          this.localPred.driftCharge >= phys.miniTurboThreshold
        );
      }
    }

    this.smokeAccumulator += dt;
    if (
      this.smokeAccumulator >= 0.04 &&
      Math.abs(this.localPred.speed) > 110 &&
      (this.localPred.isDrifting || isHardBraking || !onTrack)
    ) {
      this.smokeAccumulator = 0;
      const backX = this.localPred.x - fx * 16;
      const backZ = this.localPred.y - fy * 16;
      this.particles.emitSmoke(
        backX,
        2.5,
        backZ,
        this.localPred.isDrifting || isHardBraking
      );
    }

    // 11. Seq-Indexed Server Reconciliation (50-100ms smooth correction, zero 1s rubber-banding)
    if (!this.isOfflineFreeRoam && serverLocal) {
      if (
        Math.abs(this.reconcileOffsetX) > 0.05 ||
        Math.abs(this.reconcileOffsetY) > 0.05 ||
        Math.abs(this.reconcileOffsetAngle) > 0.002
      ) {
        const corr = 1 - Math.exp(-15 * dt);
        const stepX = this.reconcileOffsetX * corr;
        const stepY = this.reconcileOffsetY * corr;
        const stepAng = this.reconcileOffsetAngle * corr;

        this.localPred.x += stepX;
        this.localPred.y += stepY;
        this.localPred.angle = normalizeAngle(this.localPred.angle + stepAng);
        this.reconcileOffsetX -= stepX;
        this.reconcileOffsetY -= stepY;
        this.reconcileOffsetAngle -= stepAng;

        this.physicsEngine.setPositionVelocity(
          this.localPred.x,
          this.localPred.y,
          this.localPred.vx,
          this.localPred.vy,
          this.localPred.angle
        );
      }
      this.localPred.boostFuel = lerp(
        this.localPred.boostFuel,
        serverLocal.boostFuel,
        1 - Math.exp(-6 * dt)
      );
    }
  }

  private applyCrashDamage(
    vehicleId: string,
    zone: 'front' | 'rear' | 'left' | 'right',
    impactForce: number,
    vx: number,
    vz: number
  ): void {
    const visual = this.visuals.get(vehicleId);
    if (!visual) return;

    if (impactForce >= 90) {
      visual.mesh.deformZone(zone, impactForce / 220);
    }

    if (impactForce >= 165) {
      const candidates: DetachablePartKey[] =
        zone === 'front'
          ? ['frontBumper', 'hood']
          : zone === 'rear'
            ? ['rearBumper']
            : zone === 'left'
              ? ['leftDoor']
              : ['rightDoor'];

      for (const partKey of candidates) {
        if (!visual.mesh.detachedParts.has(partKey)) {
          const partMesh = visual.mesh.parts[partKey];
          if (partMesh && partMesh.visible) {
            visual.mesh.detachedParts.add(partKey);
            partMesh.getWorldPosition(this.tmpWorldPos);
            partMesh.getWorldQuaternion(this.tmpWorldQuat);
            partMesh.visible = false;
            this.debrisPool.spawn(
              partMesh,
              this.tmpWorldPos,
              this.tmpWorldQuat,
              vx,
              vz,
              impactForce
            );
          }
          break;
        }
      }
    }
  }

  private triggerImpact(
    x: number,
    z: number,
    shakeAmount: number,
    impactForce = 120
  ): void {
    this.cameraShake = Math.min(8.5, Math.max(this.cameraShake, shakeAmount));
    this.particles.emitSparks(x, 6, z, 14);
    const forceNorm = Math.min(1, Math.max(0.15, impactForce / 280));
    this.soundEngine.playImpact(forceNorm);
    if (impactForce >= 210 && this.slowMoTimer <= 0) {
      this.slowMoTimer = 0.28;
    }
  }

  private snapLocalToServer(): void {
    const serverLocal = this.serverVehicles.get(this.localSessionId);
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
        steerVisual = -this.localPred.steerAngle;

        if (
          this.localPred.isDrifting &&
          Math.abs(this.localPred.steerSmoothed) > 0.05
        ) {
          targetSlip = -this.localPred.steerSmoothed * 0.35;
        }

        targetPitch = this.localPred.pitchRad;
        targetRoll = this.localPred.rollRad;

        // Always hide local nameplate so it never blocks the car or road
        visual.mesh.nameplate.visible = false;
        visual.mesh.bodyPivot.visible = this.cameraMode !== 'bumper';
      } else {
        const buf = this.remoteBuffers.get(id);
        const renderTime = performance.now() - 100;
        let targetX = snap.x;
        let targetZ = snap.y;
        let targetAngle = snap.angle;
        let targetSpeed = snap.speed;

        if (buf && buf.length >= 2) {
          let s0 = buf[0];
          let s1 = buf[buf.length - 1];
          for (let i = 0; i < buf.length - 1; i++) {
            if (buf[i].t <= renderTime && buf[i + 1].t >= renderTime) {
              s0 = buf[i];
              s1 = buf[i + 1];
              break;
            }
          }
          const span = Math.max(1, s1.t - s0.t);
          const alpha = Math.max(0, Math.min(1, (renderTime - s0.t) / span));
          targetX = lerp(s0.x, s1.x, alpha);
          targetZ = lerp(s0.y, s1.y, alpha);
          targetAngle = lerpAngle(s0.angle, s1.angle, alpha);
          targetSpeed = lerp(s0.speed, s1.speed, alpha);
        }

        visual.renderX = lerp(visual.renderX, targetX, remoteAlpha);
        visual.renderZ = lerp(visual.renderZ, targetZ, remoteAlpha);
        visual.renderAngle = lerpAngle(
          visual.renderAngle,
          targetAngle,
          remoteAlpha
        );
        visual.renderSpeed = lerp(visual.renderSpeed, targetSpeed, remoteAlpha);
        boosting = targetSpeed > this.physicsCfg.maxSpeed * 1.05;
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

      // Emissive LED taillight intensity on brake
      visual.mesh.taillightMat.emissiveIntensity = braking ? 3.2 : 1.3;

      // Visible suspension compression & damage deformation
      if (visual.isLocal && this.localPred.initialized) {
        const comp = this.localPred.suspensionCompressions;
        const avgComp = (comp[0] + comp[1] + comp[2] + comp[3]) * 0.25;
        visual.mesh.bodyPivot.position.y = (0.35 - avgComp) * 1.8;
        for (let wIdx = 0; wIdx < 4; wIdx++) {
          visual.mesh.wheelMounts[wIdx].position.y =
            visual.mesh.wheelBaseY + (comp[wIdx] - 0.35) * 1.4;
        }
        visual.mesh.applyDamage(this.localPred.health / 100);
      } else {
        const traffic = this.isOfflineFreeRoam ? this.getTrafficCar(id) : undefined;
        if (traffic) {
          visual.mesh.applyDamage(traffic.health / 100);
        }
      }

      // Police cruiser flashing lightbar
      if (visual.mesh.lightbarRed && visual.mesh.lightbarBlue) {
        const flash = Math.floor(this.elapsedTime * 8) % 2 === 0;
        visual.mesh.lightbarRed.emissiveIntensity = flash ? 3.4 : 0.2;
        visual.mesh.lightbarBlue.emissiveIntensity = flash ? 0.2 : 3.4;
      }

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
    const localVisual = this.visuals.get(this.localSessionId);
    if (!localVisual) return;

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

    // Auto-ease orbit offset back to center after 3s of no drag
    if (
      !this.isOrbitDragging &&
      this.elapsedTime - this.lastOrbitInteractTime > 3.0
    ) {
      const ease = 1 - Math.exp(-2.2 * dt);
      this.orbitYaw = lerp(this.orbitYaw, 0, ease);
      this.orbitPitch = lerp(this.orbitPitch, 0, ease);
    }

    const baseAngle = localVisual.renderAngle;
    const viewAngle = baseAngle + this.orbitYaw;
    const fx = Math.cos(viewAngle);
    const fz = Math.sin(viewAngle);

    const isBoosting =
      this.localPred.isBoosting ||
      this.localPred.miniTurboRemaining > 0 ||
      localVisual.renderSpeed > this.physicsCfg.maxSpeed * 1.05;

    const speedRatio = Math.min(
      1.25,
      Math.abs(localVisual.renderSpeed) / this.physicsCfg.maxSpeed
    );

    const isMobileLandscape =
      !this.isPortrait &&
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 1024);

    const baseFov =
      this.cameraMode === 'overhead'
        ? 54
        : this.isPortrait
          ? 72
          : isMobileLandscape
            ? 64
            : 60;
    const targetFov = baseFov + speedRatio * 10 + (isBoosting ? 7 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = lerp(this.camera.fov, targetFov, 1 - Math.exp(-7 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Radial motion-blur streaks scaling with speed & nitro
    const highSpeedFrac = Math.max(0, speedRatio - 0.58) / 0.6;
    const targetLinesOpacity = isBoosting
      ? 0.52
      : Math.min(0.32, highSpeedFrac * 0.32);
    this.speedLinesMat.opacity = lerp(
      this.speedLinesMat.opacity,
      targetLinesOpacity,
      1 - Math.exp(-9 * dt)
    );
    if (this.speedLinesMat.opacity > 0.02) {
      this.speedLines.rotation.z += dt * 0.7;
      const pulse = 0.9 + Math.sin(this.elapsedTime * 28) * 0.1;
      this.speedLines.scale.set(pulse, pulse, 1);
    }

    const desiredPos = this.desiredPosVec;
    const desiredTarget = this.desiredTargetVec;
    const carFx = Math.cos(baseAngle);
    const carFz = Math.sin(baseAngle);

    if (this.cameraMode === 'hood') {
      desiredPos.set(
        localVisual.renderX + carFx * 4,
        13.2,
        localVisual.renderZ + carFz * 4
      );
      desiredTarget.set(
        localVisual.renderX + fx * 120,
        10 - this.orbitPitch * 25,
        localVisual.renderZ + fz * 120
      );
      this.camPos.copy(desiredPos);
      this.camTarget.copy(desiredTarget);
    } else if (this.cameraMode === 'bumper') {
      desiredPos.set(
        localVisual.renderX + carFx * 20,
        6.0,
        localVisual.renderZ + carFz * 20
      );
      desiredTarget.set(
        localVisual.renderX + fx * 130,
        5.5 - this.orbitPitch * 20,
        localVisual.renderZ + fz * 130
      );
      this.camPos.copy(desiredPos);
      this.camTarget.copy(desiredTarget);
    } else if (this.cameraMode === 'overhead') {
      const dist = 65;
      const height = 185 + this.orbitPitch * 80;
      desiredPos.set(
        localVisual.renderX - fx * dist,
        height,
        localVisual.renderZ - fz * dist
      );
      desiredTarget.set(
        localVisual.renderX + fx * 35,
        4,
        localVisual.renderZ + fz * 35
      );
      const followAlpha = 1 - Math.exp(-9 * dt);
      if (!this.camInitialized) {
        this.camPos.copy(desiredPos);
        this.camTarget.copy(desiredTarget);
        this.camInitialized = true;
      } else {
        this.camPos.lerp(desiredPos, followAlpha);
        this.camTarget.lerp(desiredTarget, followAlpha);
      }
    } else {
      // 'chase' (elevated & slightly tighter in portrait so the road fills vertical screen)
      const camDist =
        (this.isPortrait ? 88 : 98) + speedRatio * 14 + (isBoosting ? 8 : 0);
      const camHeight =
        (this.isPortrait ? 56 : 46) +
        speedRatio * 4 +
        Math.sin(this.orbitPitch) * 62;
      const lookAhead = (this.isPortrait ? 82 : 72) + speedRatio * 14;

      desiredPos.set(
        localVisual.renderX - fx * camDist,
        Math.max(12, camHeight),
        localVisual.renderZ - fz * camDist
      );
      desiredTarget.set(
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
    if (this.isOfflineFreeRoam) return 1;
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

    const idx = list.findIndex((v) => v.sessionId === this.localSessionId);
    return idx >= 0 ? idx + 1 : 1;
  }

  private emitHud(force: boolean, time = 0): void {
    if (!this.callbacks?.onHudUpdate) return;
    if (!force && time - this.lastHudEmitAt < 100) {
      return;
    }

    const local = this.serverVehicles.get(this.localSessionId);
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

    const radarBlips = this.radarBlipsBuf;
    radarBlips.length = 0;
    if (this.isOfflineFreeRoam) {
      const range = 480;
      const cosA = Math.cos(-this.localPred.angle - Math.PI / 2);
      const sinA = Math.sin(-this.localPred.angle - Math.PI / 2);
      for (let i = 0; i < this.policeAI.units.length; i++) {
        const u = this.policeAI.units[i];
        if (!u.active || u.isWrecked) continue;
        const rx = u.x - this.localPred.x;
        const rz = u.y - this.localPred.y;
        if (rx * rx + rz * rz > range * range) continue;
        radarBlips.push({
          dx: Math.round(((rx * cosA - rz * sinA) / range) * 100) / 100,
          dz: Math.round(((rx * sinA + rz * cosA) / range) * 100) / 100,
          kind: 'police'
        });
      }
      for (let i = 0; i < this.policeAI.spikeStrips.length; i++) {
        const st = this.policeAI.spikeStrips[i];
        if (st.triggered) continue;
        const rx = st.x - this.localPred.x;
        const rz = st.z - this.localPred.y;
        if (rx * rx + rz * rz > range * range) continue;
        radarBlips.push({
          dx: Math.round(((rx * cosA - rz * sinA) / range) * 100) / 100,
          dz: Math.round(((rx * sinA + rz * cosA) / range) * 100) / 100,
          kind: 'spike'
        });
      }
      if (this.trafficManager) {
        for (let i = 0; i < this.trafficManager.vehicles.length; i++) {
          const t = this.trafficManager.vehicles[i];
          if (t.isWrecked) continue;
          const rx = t.x - this.localPred.x;
          const rz = t.y - this.localPred.y;
          if (rx * rx + rz * rz > range * range) continue;
          radarBlips.push({
            dx: Math.round(((rx * cosA - rz * sinA) / range) * 100) / 100,
            dz: Math.round(((rx * sinA + rz * cosA) / range) * 100) / 100,
            kind: 'traffic'
          });
        }
      }
    }

    const activeBanner = this.wantedSystem.getActiveViolationBanner();
    const scoreBreakdown = this.isOfflineFreeRoam
      ? this.chaseScore.getBreakdown()
      : undefined;

    const hud: CarRaceHudState = {
      lap: this.isOfflineFreeRoam ? this.offlineLap : (local?.lap ?? 1),
      totalLaps: this.totalLaps,
      position: this.computeLocalPosition(),
      totalRacers: Math.max(1, this.serverVehicles.size),
      speed: speedToKmh(speedPx, 'car-race'),
      gear: getGear(speedPx, this.physicsCfg.maxSpeed),
      boostFuel: Math.round(boostFuel),
      phase: this.phase,
      countdown: this.countdown,
      isDrifting,
      driftCharge,
      cameraMode: this.cameraMode,
      weather: this.weather,
      absActive: this.localPred.absActive,
      tcsActive: this.localPred.tcsActive,
      escActive: this.localPred.escActive,
      health: Math.round(this.localPred.health),
      isWrecked: this.localPred.isWrecked,
      carName: CAR_SPECS[this.carId].name,
      wantedStars: this.wantedSystem.getStars(),
      lastViolation: activeBanner
        ? {
            id: activeBanner.id,
            title: activeBanner.title,
            stars: activeBanner.stars
          }
        : null,
      evadeProgress: Math.round(this.evadeProgress * 100),
      bustProgress: Math.round(this.bustProgress * 100),
      isBusted: this.isBusted,
      radioChatter: this.radioChatter,
      policeCount: this.policeAI.getActiveNonWreckedCount(),
      chaseScore: scoreBreakdown,
      radarBlips: [...radarBlips],
      playerAngle: this.localPred.angle,
      debugStats: {
        fps: Math.round(this.smoothedFps),
        frameMs: Math.round(this.smoothedFrameMs * 10) / 10,
        drawCalls: this.renderer.info.render.calls,
        activePolice: this.policeAI.getActiveCount(),
        physicsBodies: this.physicsEngine.world.bodies.length,
        quality: this.settings.graphicsQuality
      }
    };

    const sig = `${hud.lap}|${hud.totalLaps}|${hud.position}|${hud.totalRacers}|${hud.speed}|${hud.gear}|${hud.boostFuel}|${hud.phase}|${hud.countdown}|${hud.isDrifting ? 1 : 0}|${hud.driftCharge}|${hud.cameraMode}|${hud.absActive ? 1 : 0}|${hud.tcsActive ? 1 : 0}|${hud.escActive ? 1 : 0}|${hud.health}|${hud.isWrecked ? 1 : 0}|${hud.wantedStars}|${hud.lastViolation?.id ?? 0}|${hud.evadeProgress}|${hud.bustProgress}|${hud.isBusted ? 1 : 0}|${hud.radioChatter ?? ''}|${hud.policeCount}|${scoreBreakdown?.totalScore ?? 0}|${radarBlips.length}`;
    if (!force && sig === this.lastHudSignature) {
      return;
    }

    this.lastHudEmitAt = time;
    this.lastHudSignature = sig;
    this.callbacks.onHudUpdate(hud);
  }

  private readonly loop = (now: number): void => {
    if (this.isDestroyed || this.isTabPaused) return;
    this.rafId = requestAnimationFrame(this.loop);

    const deltaMs = now - this.lastFrameTime;
    this.lastFrameTime = now;
    const rawDt = Math.min(Math.max(deltaMs, 0), 50) / 1000;
    if (deltaMs > 0 && deltaMs < 200) {
      this.smoothedFrameMs = lerp(this.smoothedFrameMs, deltaMs, 0.12);
      this.smoothedFps = lerp(this.smoothedFps, 1000 / Math.max(1, deltaMs), 0.12);
    }

    // Auto-downscale graphics quality only if FPS stays below 28 for 4.0s
    if (rawDt > 0.036 && this.settings.graphicsQuality !== 'low') {
      this.lowFpsTimer += rawDt;
      if (this.lowFpsTimer >= 4.0) {
        this.lowFpsTimer = 0;
        const nextQ =
          this.settings.graphicsQuality === 'high' ? 'medium' : 'low';
        this.updateSettings({ graphicsQuality: nextQ });
      }
    } else {
      this.lowFpsTimer = Math.max(0, this.lowFpsTimer - rawDt * 0.5);
    }

    let timeScale = 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      timeScale = 0.38 + (1 - this.slowMoTimer / 0.28) * 0.62;
    }
    const dt = rawDt * timeScale;

    this.elapsedTime += dt;
    this.skyUniforms.uTime.value = this.elapsedTime;

    const input = this.sampleInput(dt);
    if (this.phase === 'racing') {
      if (this.isOfflineFreeRoam) {
        this.stepOfflineTraffic(dt);
      } else {
        this.maybeSendInput(now, input);
      }
      this.stepLocalPrediction(input, dt);
      if (this.isOfflineFreeRoam && !this.isBusted) {
        if (!this.localPred.isWrecked) {
          this.wantedSystem.update(
            dt,
            {
              x: this.localPred.x,
              y: this.localPred.y,
              angle: this.localPred.angle,
              kmh: speedToKmh(this.localPred.speed, 'car-race'),
              isDrifting: this.localPred.isDrifting,
              onTrack: this.isOnTrack(this.localPred.x, this.localPred.y)
            },
            this.track,
            this.mapId,
            this.trackAssets.trafficLights
          );
        }

        const stars = this.wantedSystem.getStars();
        const policeOut = this.policeAI.update(
          dt,
          stars,
          this.elapsedTime,
          {
            x: this.localPred.x,
            y: this.localPred.y,
            vx: this.localPred.vx,
            vy: this.localPred.vy,
            angle: this.localPred.angle,
            speed: this.localPred.speed,
            kmh: speedToKmh(this.localPred.speed, 'car-race'),
            health: this.localPred.health,
            isWrecked: this.localPred.isWrecked
          },
          (f) => this.soundEngine.playImpact(f),
          (x, z) => this.particles.emitSparks(x, 6, z, 12)
        );
        this.evadeProgress = policeOut.evadeProgress;
        this.bustProgress = policeOut.bustProgress;
        this.isBusted = policeOut.isBusted;
        this.radioChatter = policeOut.radioChatter;
        this.soundEngine.setSiren(stars > 0 && !this.isBusted);

        this.chaseScore.update(
          dt,
          {
            x: this.localPred.x,
            y: this.localPred.y,
            kmh: speedToKmh(this.localPred.speed, 'car-race'),
            isDrifting: this.localPred.isDrifting
          },
          this.trafficManager?.vehicles ?? [],
          policeOut.policeDamagedDelta
        );

        if (policeOut.hitSpikeStrip) {
          this.spikeSlowTimer = 4.5;
          this.localPred.health = Math.max(0, this.localPred.health - 18);
          this.localPred.speed *= 0.52;
          this.localPred.vx *= 0.52;
          this.localPred.vy *= 0.52;
          this.physicsEngine.setPositionVelocity(
            this.localPred.x,
            this.localPred.y,
            this.localPred.vx,
            this.localPred.vy,
            this.localPred.angle
          );
        }
        if (this.spikeSlowTimer > 0) {
          this.spikeSlowTimer = Math.max(0, this.spikeSlowTimer - dt);
          this.localPred.speed *= 1 - 0.5 * dt;
          this.localPred.vx *= 1 - 0.5 * dt;
          this.localPred.vy *= 1 - 0.5 * dt;
          if (Math.random() < 0.4) {
            this.particles.emitSmoke(this.localPred.x, 2.5, this.localPred.y, true);
          }
        }
        if (policeOut.evaded) {
          this.wantedSystem.reset();
          this.soundEngine.setSiren(false);
          if (this.mode === 'police-chase') {
            this.chaseScore.addPoliceDamage(180);
          }
        }
      }
    } else {
      this.snapLocalToServer();
    }

    const speedRatio = Math.min(
      1,
      Math.abs(this.localPred.speed) / Math.max(1, this.physicsCfg.maxSpeed)
    );
    const gear = getGear(this.localPred.speed, this.physicsCfg.maxSpeed);
    const slipSound =
      this.localPred.isDrifting ||
      (input.brake && Math.abs(this.localPred.speed) > 120)
        ? Math.min(1, 0.35 + Math.abs(this.localPred.slipAngleRad) * 1.6)
        : Math.max(0, (Math.abs(this.localPred.slipAngleRad) - 0.14) * 2.2);
    this.soundEngine.update(
      speedRatio,
      typeof gear === 'number' ? gear : 1,
      input.throttle,
      this.localPred.isBoosting,
      slipSound,
      this.localPred.isWrecked
    );

    for (const pad of this.boostPads) {
      pad.chevron.scale.set(
        0.25,
        1 + Math.sin(this.elapsedTime * 4) * 0.08,
        1 + Math.sin(this.elapsedTime * 4) * 0.08
      );
    }

    this.trackAssets.updateTrafficLights(this.elapsedTime);
    this.trackAssets.updateEnvironment(this.elapsedTime);
    if (this.weather === 'rain' && Math.abs(this.localPred.speed) > 130) {
      const fx = Math.cos(this.localPred.angle);
      const fz = Math.sin(this.localPred.angle);
      this.particles.emitRainSpray(
        this.localPred.x - fx * 15,
        2.2,
        this.localPred.y - fz * 15,
        -this.localPred.vx,
        -this.localPred.vy
      );
    }
    if (this.rainLines.visible) {
      const posAttr = this.rainLines.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const arr = this.rainPositions;
      const fallSpeed = 165 * rawDt;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= fallSpeed;
        arr[i + 4] -= fallSpeed;
        if (arr[i + 1] < -45) {
          const ny = 45;
          arr[i + 1] = ny;
          arr[i + 4] = ny - 6.5;
        }
      }
      posAttr.needsUpdate = true;
    }

    this.updateVisuals(input, dt);
    this.particles.update(dt);
    this.debrisPool.update(dt);
    this.updateCameraAndShadows(dt);
    this.emitHud(false, now);

    if (this.useBloom) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;

    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.inputManager.dispose();
    this.soundEngine.dispose();
    this.policeAI.clearAll();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('orientationchange', this.handleOrientationResize);
    window.removeEventListener('resize', this.handleOrientationResize);
    window.removeEventListener('pointerdown', this.handleAudioUnlock);
    window.removeEventListener('keydown', this.handleAudioUnlock);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointermove', this.handlePointerMove);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('pointercancel', this.handlePointerUp);
    canvas.removeEventListener('dblclick', this.handleDoubleClick);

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
    this.debrisPool.dispose();
    this.trackAssets.dispose();
    if (this.planarReflector) {
      this.scene.remove(this.planarReflector);
      this.planarReflector.geometry.dispose();
      this.planarReflector.dispose();
      this.planarReflector = null;
    }
    this.composer.dispose();
    this.envRT.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.speedLines.geometry.dispose();
    this.speedLinesMat.dispose();

    this.renderer.dispose();
    if (canvas.parentNode === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
