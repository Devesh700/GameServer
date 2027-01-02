import type { Room } from 'colyseus.js';
import type {
  GameMode,
  MapId,
  PlayerInput,
  RaceFinishedEvent,
  RoomPhase
} from '@gamehub/shared';

import type { GameSettings } from './settings';
import type { CarSpec } from './physics/VehiclePhysics';
import type { ChaseScoreBreakdown } from './police/ChaseScoreSystem';

export interface RadarBlip {
  dx: number; // -1..1 relative to player
  dz: number; // -1..1 relative to player
  kind: 'police' | 'traffic' | 'spike';
}

export type TouchInputState = Omit<PlayerInput, 'seq'>;

export type CameraMode = 'chase' | 'hood' | 'bumper' | 'overhead';
export type WeatherMode = 'day' | 'dusk' | 'night' | 'rain';

export interface CarRaceHudState {
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  speed: number;
  gear?: number | 'R';
  boostFuel: number;
  phase: RoomPhase;
  countdown: number;
  isDrifting?: boolean;
  driftCharge?: number;
  cameraMode?: CameraMode;
  weather?: WeatherMode;
  absActive?: boolean;
  tcsActive?: boolean;
  escActive?: boolean;
  health?: number;
  isWrecked?: boolean;
  carName?: string;
  wantedStars?: number;
  lastViolation?: { id: number; title: string; stars: number } | null;
  evadeProgress?: number;
  bustProgress?: number;
  isBusted?: boolean;
  radioChatter?: string | null;
  policeCount?: number;
  chaseScore?: ChaseScoreBreakdown;
  radarBlips?: RadarBlip[];
  playerAngle?: number;
  debugStats?: {
    fps: number;
    frameMs: number;
    drawCalls: number;
    activePolice: number;
    physicsBodies: number;
    quality: string;
  };
}

export interface CarRaceControls {
  cycleCamera: () => CameraMode;
  setCameraMode: (mode: CameraMode) => void;
  setWeather: (weather: WeatherMode) => void;
  getSettings: () => GameSettings;
  updateSettings: (patch: Partial<GameSettings>) => GameSettings;
  setMuted?: (muted: boolean) => void;
  restartPursuit?: () => void;
  calibrateGyro?: () => void;
}

export interface CarRaceCallbacks {
  onHudUpdate?: (hud: CarRaceHudState) => void;
  onCountdown?: (countdown: number) => void;
  onRaceStart?: () => void;
  onLapCompleted?: (event: {
    sessionId: string;
    lap: number;
    lapTimeMs: number;
  }) => void;
  onRaceFinished?: (event: RaceFinishedEvent) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
  onReady?: (controls: CarRaceControls) => void;
}

export interface CarRaceMountOptions {
  container: HTMLElement;
  room: Room | null;
  touchInputRef?: { current: TouchInputState };
  callbacks?: CarRaceCallbacks;
  mapId?: MapId;
  mode?: GameMode;
  carId?: CarSpec['id'];
  weather?: WeatherMode;
}

export interface ServerVehicleSnapshot {
  sessionId: string;
  displayName: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  lap: number;
  checkpointIndex: number;
  boostFuel: number;
  isBot: boolean;
  isReady: boolean;
  finished: boolean;
  finishTimeMs: number;
  vehicleColor: string;
  lastProcessedSeq: number;
  isDrifting?: boolean;
  driftCharge?: number;
}
