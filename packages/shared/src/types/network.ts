import type { GameMode, GameSlug, MapId, MatchResultPayload, RoomPhase } from './game.js';

export interface PlayerInput {
  seq: number;
  timestamp?: number;
  throttle: boolean;
  brake: boolean;
  steer: number;
  boost: boolean;
  drift?: boolean;
}

export type ClientMessageType = 'input' | 'ready' | 'rematch';

export type ServerMessageType =
  | 'countdown'
  | 'race_start'
  | 'lap_completed'
  | 'race_finished'
  | 'error';

export interface JoinRoomOptions {
  gameSlug: GameSlug;
  displayName: string;
  userId?: string | null;
  roomCode?: string;
  vehicleColor?: string;
  mapId?: MapId;
  mode?: GameMode;
}

export interface VehicleStateSnapshot {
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
  lastProcessedSeq?: number;
  isDrifting?: boolean;
  driftCharge?: number;
}

export interface RaceFinishedEvent {
  phase: RoomPhase;
  results: MatchResultPayload[];
}
