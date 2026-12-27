import { MapSchema, Schema, type } from '@colyseus/schema';
import type { GameMode, GameSlug, MapId, RoomPhase } from '@gamehub/shared';

export class VehicleSchema extends Schema {
  @type('string') sessionId: string = '';
  @type('string') displayName: string = 'Racer';
  @type('number') x: number = 0;
  @type('number') y: number = 0;
  @type('number') angle: number = 0;
  @type('number') speed: number = 0;
  @type('number') lap: number = 1;
  @type('number') checkpointIndex: number = 0;
  @type('number') boostFuel: number = 100;
  @type('boolean') isBot: boolean = false;
  @type('boolean') isReady: boolean = false;
  @type('boolean') finished: boolean = false;
  @type('number') finishTimeMs: number = 0;
  @type('string') vehicleColor: string = '#3b82f6';
  @type('number') lastProcessedSeq: number = 0;
  @type('boolean') isDrifting: boolean = false;
  @type('number') driftCharge: number = 0;
}

export class RaceState extends Schema {
  @type('string') gameSlug: GameSlug = 'car-race';
  @type('string') mapId: MapId = 'coastal-highway';
  @type('string') mode: GameMode = 'circuit';
  @type('number') totalLaps: number = 3;
  @type('string') phase: RoomPhase = 'waiting';
  @type('number') countdown: number = 0;
  @type('string') roomCode: string = '';
  @type('number') elapsedMs: number = 0;
  @type({ map: VehicleSchema }) vehicles = new MapSchema<VehicleSchema>();
}
