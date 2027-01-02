import type { Room } from 'colyseus.js';
import type { GameMode, MapId, RaceFinishedEvent, RoomPhase } from '@gamehub/shared';
import type { TouchInputState } from '@/components/TouchControls';

export type MotorRaceCameraMode = 'chase' | 'cockpit' | 'bumper' | 'overhead';

export interface MotorRaceController {
  cycleCamera: () => MotorRaceCameraMode;
  setCameraMode: (mode: MotorRaceCameraMode) => void;
  resetCameraOrbit: () => void;
}

export interface MotorRaceHudState {
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  speed: number;
  gear?: number | 'R';
  boostFuel: number;
  phase: RoomPhase;
  countdown: number;
  elapsedMs: number;
  isDrifting?: boolean;
  driftCharge?: number;
  cameraMode?: MotorRaceCameraMode;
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
  onCameraModeChange?: (mode: MotorRaceCameraMode) => void;
}

export interface MountMotorRaceOptions {
  container: HTMLDivElement;
  room: Room | null;
  mapId?: MapId;
  mode?: GameMode;
  touchInputRef?: { current: TouchInputState };
  callbacks?: MotorRaceCallbacks;
  onReady?: (controller: MotorRaceController) => void;
}

export interface HighwayObstacle {
  x: number;
  y: number;
  radius: number;
}

/**
 * Matches HIGHWAY_OBSTACLES in apps/game-server/src/rooms/MotorRaceRoom.ts
 */
export const HIGHWAY_OBSTACLES: HighwayObstacle[] = [
  { x: 580, y: 245, radius: 18 },
  { x: 1120, y: 275, radius: 18 },
  { x: 1405, y: 520, radius: 18 },
  { x: 1100, y: 1005, radius: 18 },
  { x: 560, y: 1035, radius: 18 },
  { x: 215, y: 740, radius: 18 }
];
