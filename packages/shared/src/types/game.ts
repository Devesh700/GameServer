export type GameSlug = 'car-race' | 'motor-race';

export type RoomPhase = 'waiting' | 'countdown' | 'racing' | 'finished';

export interface GameCatalogItem {
  slug: GameSlug;
  name: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  laps: number;
  accentColor: string;
  isAvailable: boolean;
}

export interface PlayerMeta {
  sessionId: string;
  userId: string | null;
  displayName: string;
  vehicleColor: string;
  isBot: boolean;
  isReady: boolean;
}

export interface MatchResultPayload {
  sessionId: string;
  userId: string | null;
  displayName: string;
  placement: number;
  finishTimeMs: number;
  bestLapMs: number | null;
  isBot: boolean;
}

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    slug: 'car-race',
    name: 'Car Race',
    description: 'High-grip 2.5D circuit racing with boost pads, drifting, and 3-lap multiplayer sprints.',
    minPlayers: 2,
    maxPlayers: 6,
    laps: 3,
    accentColor: '#3b82f6',
    isAvailable: true
  },
  {
    slug: 'motor-race',
    name: 'Motor Race',
    description: 'High-speed arcade bike racing with tight lean handling, nitro pickups, and highway obstacles.',
    minPlayers: 2,
    maxPlayers: 6,
    laps: 3,
    accentColor: '#f97316',
    isAvailable: true
  }
];
