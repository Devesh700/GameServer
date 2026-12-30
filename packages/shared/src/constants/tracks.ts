import type { GameSlug, MapId } from '../types/game.js';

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
  mapId?: MapId;
  name: string;
  worldWidth: number;
  worldHeight: number;
  roadWidth: number;
  waypoints: Vec2[];
  checkpoints: CheckpointRect[];
  boostPads: BoostPad[];
  spawnPoints: Array<{ x: number; y: number; angle: number }>;
}

const COASTAL_HIGHWAY: TrackConfig = {
  gameSlug: 'car-race',
  mapId: 'coastal-highway',
  name: 'Coastal Highway',
  worldWidth: 2400,
  worldHeight: 1800,
  roadWidth: 165,
  waypoints: [
    { x: 400, y: 300 },
    { x: 1400, y: 300 },
    { x: 1750, y: 340 },
    { x: 2050, y: 560 },
    { x: 2000, y: 880 },
    { x: 1650, y: 1020 },
    { x: 1320, y: 920 },
    { x: 1050, y: 1140 },
    { x: 1380, y: 1380 },
    { x: 1800, y: 1480 },
    { x: 1100, y: 1520 },
    { x: 500, y: 1480 },
    { x: 260, y: 1260 },
    { x: 280, y: 820 },
    { x: 240, y: 460 }
  ],
  checkpoints: [
    { id: 0, x: 850, y: 300, width: 50, height: 180 },
    { id: 1, x: 2025, y: 720, width: 180, height: 50 },
    { id: 2, x: 1185, y: 1030, width: 180, height: 180 },
    { id: 3, x: 1100, y: 1520, width: 50, height: 180 },
    { id: 4, x: 270, y: 820, width: 180, height: 50 }
  ],
  boostPads: [
    { x: 1150, y: 300, radius: 34 },
    { x: 1450, y: 1500, radius: 34 },
    { x: 270, y: 980, radius: 34 }
  ],
  spawnPoints: [
    { x: 710, y: 268, angle: 0 },
    { x: 710, y: 332, angle: 0 },
    { x: 630, y: 268, angle: 0 },
    { x: 630, y: 332, angle: 0 },
    { x: 550, y: 268, angle: 0 },
    { x: 550, y: 332, angle: 0 }
  ]
};

const ALPINE_PASS: TrackConfig = {
  gameSlug: 'motor-race',
  mapId: 'alpine-pass',
  name: 'Alpine Pass',
  worldWidth: 2400,
  worldHeight: 1800,
  roadWidth: 155,
  waypoints: [
    { x: 360, y: 280 },
    { x: 1250, y: 280 },
    { x: 1650, y: 340 },
    { x: 1980, y: 540 },
    { x: 1550, y: 740 },
    { x: 1950, y: 960 },
    { x: 2050, y: 1280 },
    { x: 1620, y: 1520 },
    { x: 1180, y: 1300 },
    { x: 820, y: 1520 },
    { x: 380, y: 1460 },
    { x: 240, y: 1140 },
    { x: 460, y: 820 },
    { x: 240, y: 520 }
  ],
  checkpoints: [
    { id: 0, x: 800, y: 280, width: 50, height: 180 },
    { id: 1, x: 1765, y: 640, width: 180, height: 180 },
    { id: 2, x: 1835, y: 1400, width: 180, height: 180 },
    { id: 3, x: 820, y: 1520, width: 50, height: 180 },
    { id: 4, x: 350, y: 820, width: 180, height: 180 }
  ],
  boostPads: [
    { x: 1050, y: 280, radius: 34 },
    { x: 1750, y: 850, radius: 34 },
    { x: 1000, y: 1410, radius: 34 }
  ],
  spawnPoints: [
    { x: 640, y: 248, angle: 0 },
    { x: 640, y: 312, angle: 0 },
    { x: 560, y: 248, angle: 0 },
    { x: 560, y: 312, angle: 0 },
    { x: 480, y: 248, angle: 0 },
    { x: 480, y: 312, angle: 0 }
  ]
};

const CITY_CIRCUIT: TrackConfig = {
  gameSlug: 'car-race',
  mapId: 'city-circuit',
  name: 'Metro Grand Prix',
  worldWidth: 2400,
  worldHeight: 1800,
  roadWidth: 165,
  waypoints: [
    { x: 340, y: 300 },
    { x: 1450, y: 300 },
    { x: 1950, y: 300 },
    { x: 1950, y: 780 },
    { x: 1520, y: 780 },
    { x: 1520, y: 1080 },
    { x: 1950, y: 1080 },
    { x: 1950, y: 1480 },
    { x: 1250, y: 1480 },
    { x: 1250, y: 1220 },
    { x: 780, y: 1220 },
    { x: 780, y: 1480 },
    { x: 340, y: 1480 },
    { x: 340, y: 880 }
  ],
  checkpoints: [
    { id: 0, x: 850, y: 300, width: 50, height: 180 },
    { id: 1, x: 1950, y: 540, width: 180, height: 50 },
    { id: 2, x: 1735, y: 1080, width: 50, height: 180 },
    { id: 3, x: 1015, y: 1220, width: 50, height: 180 },
    { id: 4, x: 340, y: 880, width: 180, height: 50 }
  ],
  boostPads: [
    { x: 1220, y: 300, radius: 34 },
    { x: 1950, y: 1280, radius: 34 },
    { x: 340, y: 1120, radius: 34 }
  ],
  spawnPoints: [
    { x: 660, y: 268, angle: 0 },
    { x: 660, y: 332, angle: 0 },
    { x: 580, y: 268, angle: 0 },
    { x: 580, y: 332, angle: 0 },
    { x: 500, y: 268, angle: 0 },
    { x: 500, y: 332, angle: 0 }
  ]
};

const METRO_OPEN_WORLD: TrackConfig = {
  gameSlug: 'car-race',
  mapId: 'metro-open-world',
  name: 'Los Metro Open World',
  worldWidth: 4800,
  worldHeight: 4800,
  roadWidth: 210,
  waypoints: [
    { x: 650, y: 520 },
    { x: 2400, y: 520 },
    { x: 3950, y: 560 },
    { x: 4280, y: 1200 },
    { x: 4260, y: 2400 },
    { x: 3820, y: 2820 },
    { x: 3150, y: 2400 },
    { x: 2400, y: 2400 },
    { x: 2400, y: 3450 },
    { x: 3650, y: 3900 },
    { x: 4180, y: 4220 },
    { x: 2600, y: 4280 },
    { x: 1200, y: 4200 },
    { x: 620, y: 3600 },
    { x: 620, y: 2400 },
    { x: 1350, y: 1850 },
    { x: 650, y: 1250 }
  ],
  checkpoints: [
    { id: 0, x: 1500, y: 520, width: 60, height: 220 },
    { id: 1, x: 4260, y: 1800, width: 220, height: 60 },
    { id: 2, x: 2400, y: 2400, width: 220, height: 220 },
    { id: 3, x: 3650, y: 3900, width: 220, height: 220 },
    { id: 4, x: 1200, y: 4200, width: 60, height: 220 },
    { id: 5, x: 620, y: 2400, width: 220, height: 60 }
  ],
  boostPads: [
    { x: 1900, y: 520, radius: 42 },
    { x: 4260, y: 2050, radius: 42 },
    { x: 2400, y: 2950, radius: 42 },
    { x: 3300, y: 4260, radius: 42 },
    { x: 620, y: 2900, radius: 42 },
    { x: 980, y: 1540, radius: 42 }
  ],
  spawnPoints: [
    { x: 1180, y: 480, angle: 0 },
    { x: 1180, y: 560, angle: 0 },
    { x: 1080, y: 480, angle: 0 },
    { x: 1080, y: 560, angle: 0 },
    { x: 980, y: 480, angle: 0 },
    { x: 980, y: 560, angle: 0 }
  ]
};

export const MAPS: Record<MapId, TrackConfig> = {
  'coastal-highway': COASTAL_HIGHWAY,
  'alpine-pass': ALPINE_PASS,
  'city-circuit': CITY_CIRCUIT,
  'metro-open-world': METRO_OPEN_WORLD
};

export function getTrackConfig(mapId?: MapId, gameSlug: GameSlug = 'car-race'): TrackConfig {
  const resolvedMapId: MapId = mapId && mapId in MAPS ? mapId : 'coastal-highway';
  return {
    ...MAPS[resolvedMapId],
    gameSlug,
    mapId: resolvedMapId
  };
}

export const TRACKS: Record<GameSlug, TrackConfig> = {
  'car-race': getTrackConfig('coastal-highway', 'car-race'),
  'motor-race': getTrackConfig('alpine-pass', 'motor-race')
};
