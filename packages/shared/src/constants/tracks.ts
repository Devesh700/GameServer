import type { GameSlug } from '../types/game.js';

export interface Vec2 {
  x: number;
  y: number;
}

export interface CheckpointRect {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BoostPad {
  x: number;
  y: number;
  radius: number;
}

export interface TrackConfig {
  gameSlug: GameSlug;
  name: string;
  worldWidth: number;
  worldHeight: number;
  roadWidth: number;
  waypoints: Vec2[];
  checkpoints: CheckpointRect[];
  boostPads: BoostPad[];
  spawnPoints: Array<{ x: number; y: number; angle: number }>;
}

const DEFAULT_WAYPOINTS: Vec2[] = [
  { x: 400, y: 260 },
  { x: 1150, y: 260 },
  { x: 1420, y: 450 },
  { x: 1420, y: 850 },
  { x: 1150, y: 1020 },
  { x: 400, y: 1020 },
  { x: 200, y: 820 },
  { x: 200, y: 460 }
];

const DEFAULT_CHECKPOINTS: CheckpointRect[] = [
  { id: 0, x: 750, y: 260, width: 40, height: 180 },
  { id: 1, x: 1420, y: 650, width: 180, height: 40 },
  { id: 2, x: 750, y: 1020, width: 40, height: 180 },
  { id: 3, x: 200, y: 650, width: 180, height: 40 }
];

const DEFAULT_SPAWNS = [
  { x: 660, y: 225, angle: 0 },
  { x: 660, y: 295, angle: 0 },
  { x: 580, y: 225, angle: 0 },
  { x: 580, y: 295, angle: 0 },
  { x: 500, y: 225, angle: 0 },
  { x: 500, y: 295, angle: 0 }
];

export const TRACKS: Record<GameSlug, TrackConfig> = {
  'car-race': {
    gameSlug: 'car-race',
    name: 'Apex Circuit',
    worldWidth: 1650,
    worldHeight: 1250,
    roadWidth: 170,
    waypoints: DEFAULT_WAYPOINTS,
    checkpoints: DEFAULT_CHECKPOINTS,
    boostPads: [
      { x: 980, y: 260, radius: 34 },
      { x: 950, y: 1020, radius: 34 }
    ],
    spawnPoints: DEFAULT_SPAWNS
  },
  'motor-race': {
    gameSlug: 'motor-race',
    name: 'Nitro Expressway',
    worldWidth: 1650,
    worldHeight: 1250,
    roadWidth: 155,
    waypoints: DEFAULT_WAYPOINTS,
    checkpoints: DEFAULT_CHECKPOINTS,
    boostPads: [
      { x: 980, y: 260, radius: 34 },
      { x: 1420, y: 650, radius: 34 },
      { x: 950, y: 1020, radius: 34 }
    ],
    spawnPoints: DEFAULT_SPAWNS
  }
};
