export type GameSlug = 'car-race' | 'motor-race';

export type GameMode = 'circuit' | 'sprint' | 'time-trial' | 'free-roam' | 'police-chase';

export type MapId = 'coastal-highway' | 'alpine-pass' | 'city-circuit' | 'metro-open-world';

export type RoomPhase = 'waiting' | 'countdown' | 'racing' | 'finished';

export interface MapCatalogItem {
  id: MapId;
  name: string;
  subtitle: string;
  environment: 'coastal' | 'alpine' | 'city';
  difficulty: 'Easy' | 'Medium' | 'Hard';
}

export interface ModeCatalogItem {
  id: GameMode;
  name: string;
  laps: number;
  description: string;
}

export const MAP_CATALOG: MapCatalogItem[] = [
  {
    id: 'coastal-highway',
    name: 'Coastal Highway',
    subtitle: 'Oceanfront S-Curves & Hairpin',
    environment: 'coastal',
    difficulty: 'Easy'
  },
  {
    id: 'alpine-pass',
    name: 'Alpine Pass',
    subtitle: 'Mountain Switchbacks & Hairpins',
    environment: 'alpine',
    difficulty: 'Hard'
  },
  {
    id: 'city-circuit',
    name: 'Metro Grand Prix',
    subtitle: 'Street 90s & Fast Chicane',
    environment: 'city',
    difficulty: 'Medium'
  },
  {
    id: 'metro-open-world',
    name: 'Los Metro Open World',
    subtitle: '4800m Multi-District Free Roam',
    environment: 'city',
    difficulty: 'Medium'
  }
];

export const MODE_CATALOG: ModeCatalogItem[] = [
  {
    id: 'circuit',
    name: 'Circuit Race',
    laps: 3,
    description: '3-lap multiplayer race with AI bot fill and podium finish.'
  },
  {
    id: 'sprint',
    name: 'Sprint',
    laps: 1,
    description: 'High-stakes 1-lap dash to the finish line.'
  },
  {
    id: 'time-trial',
    name: 'Time Trial',
    laps: 3,
    description: 'Solo 3-lap hotlap session with no AI opponents.'
  },
  {
    id: 'free-roam',
    name: 'Free Roam (Offline)',
    laps: 0,
    description: 'Roam freely offline with AI traffic — no server connection required.'
  },
  {
    id: 'police-chase',
    name: 'Police Chase (Offline)',
    laps: 0,
    description: 'Endless offline police pursuit with score multipliers, radar, and escape challenges.'
  }
];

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
