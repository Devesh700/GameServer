export interface ChaseScoreBreakdown {
  totalScore: number;
  distanceScore: number;
  nearMissScore: number;
  driftScore: number;
  policeDamageScore: number;
  nearMissCount: number;
  distanceMeters: number;
}

export interface PoliceChaseLeaderboardEntry {
  id: string;
  score: number;
  mapName: string;
  carName: string;
  distanceMeters: number;
  maxStars: number;
  date: string;
}

const LEADERBOARD_KEY = 'gamehub_police_chase_scores_v1';

export function loadPoliceChaseLeaderboard(): PoliceChaseLeaderboardEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePoliceChaseScore(
  entry: Omit<PoliceChaseLeaderboardEntry, 'id' | 'date'>
): PoliceChaseLeaderboardEntry[] {
  if (typeof window === 'undefined') return [];
  const current = loadPoliceChaseLeaderboard();
  const next: PoliceChaseLeaderboardEntry[] = [
    ...current,
    {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toLocaleDateString()
    }
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  try {
    window.localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export class ChaseScoreSystem {
  private distanceMeters = 0;
  private nearMissScore = 0;
  private nearMissCount = 0;
  private driftScore = 0;
  private policeDamageScore = 0;
  private nearMissCooldowns = new Map<string, number>();

  reset(): void {
    this.distanceMeters = 0;
    this.nearMissScore = 0;
    this.nearMissCount = 0;
    this.driftScore = 0;
    this.policeDamageScore = 0;
    this.nearMissCooldowns.clear();
  }

  addPoliceDamage(dmg: number): void {
    if (dmg > 0) {
      this.policeDamageScore += Math.round(dmg * 6);
    }
  }

  update(
    dt: number,
    player: { x: number; y: number; kmh: number; isDrifting: boolean },
    traffic: Array<{ id: string; x: number; y: number }>,
    policeDamagedDelta: number
  ): void {
    if (policeDamagedDelta > 0) {
      this.addPoliceDamage(policeDamagedDelta);
    }

    // Distance survived (meters approx)
    if (player.kmh > 5) {
      this.distanceMeters += (player.kmh / 3.6) * dt;
    }

    // Drift points
    if (player.isDrifting && player.kmh > 65) {
      this.driftScore += Math.round(140 * dt);
    }

    // Near misses against civilian traffic at high speed
    for (const [k, v] of this.nearMissCooldowns.entries()) {
      if (v <= dt) this.nearMissCooldowns.delete(k);
      else this.nearMissCooldowns.set(k, v - dt);
    }

    if (player.kmh > 95) {
      for (const car of traffic) {
        if (this.nearMissCooldowns.has(car.id)) continue;
        const d = Math.hypot(player.x - car.x, player.y - car.y);
        if (d > 38 && d < 66) {
          this.nearMissCooldowns.set(car.id, 3.0);
          this.nearMissCount += 1;
          this.nearMissScore += 150;
        }
      }
    }
  }

  getBreakdown(): ChaseScoreBreakdown {
    const distanceScore = Math.round(this.distanceMeters * 0.5);
    const totalScore =
      distanceScore +
      this.nearMissScore +
      this.driftScore +
      this.policeDamageScore;
    return {
      totalScore,
      distanceScore,
      nearMissScore: this.nearMissScore,
      driftScore: this.driftScore,
      policeDamageScore: this.policeDamageScore,
      nearMissCount: this.nearMissCount,
      distanceMeters: Math.round(this.distanceMeters)
    };
  }
}
