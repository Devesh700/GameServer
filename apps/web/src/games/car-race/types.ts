import type { Room } from 'colyseus.js';
import type {
  GameMode,
  MapId,
  PlayerInput,
  RaceFinishedEvent,
  RoomPhase
} from '@gamehub/shared';

export type TouchInputState = Omit<PlayerInput, 'seq'>;

export type CameraMode = 'chase' | 'hood' | 'bumper' | 'overhead';

export interface CarRaceHudState {
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  speed: number;
  gear?: number;
  boostFuel: number;
  phase: RoomPhase;
  countdown: number;
  isDrifting?: boolean;
  driftCharge?: number;
  cameraMode?: CameraMode;
}

export interface CarRaceControls {
  cycleCamera: () => CameraMode;
  setCameraMode: (mode: CameraMode) => void;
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
