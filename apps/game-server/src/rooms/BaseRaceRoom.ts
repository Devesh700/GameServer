import { Room, type Client } from '@colyseus/core';
import {
  BOT_FILL_WAIT_MS,
  COUNTDOWN_SECONDS,
  GAME_CATALOG,
  LAPS_TO_WIN,
  MAPS,
  MAX_INPUT_RATE_PER_SEC,
  MODE_CATALOG,
  RECONNECT_GRACE_SECONDS,
  SERVER_TICK_MS,
  VEHICLE_PHYSICS,
  getTrackConfig,
  type GameMode,
  type GameSlug,
  type JoinRoomOptions,
  type MapId,
  type MatchResultPayload,
  type PlayerInput,
  type TrackConfig,
  type Vec2,
  type VehiclePhysicsConfig
} from '@gamehub/shared';
import { RaceState, VehicleSchema } from '../schemas/RaceState.js';
import { recordMatchResults } from '../services/supabase.js';

interface PlayerRuntime {
  userId: string | null;
  latestInput: PlayerInput;
  rateWindowStartMs: number;
  rateCount: number;
  lapStartMs: number;
  bestLapMs: number | null;
}

interface BotRuntime {
  waypointIndex: number;
  laneOffset: number;
  lapStartMs: number;
  bestLapMs: number | null;
}

const BOT_NAMES = ['ApexBot', 'TurboBot', 'DriftBot', 'NitroBot', 'VortexBot'];
const BOT_COLORS = ['#ef4444', '#10b981', '#eab308', '#a855f7', '#ec4899'];
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return code;
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): { x: number; y: number; distSq: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const px = p.x - a.x;
    const py = p.y - a.y;
    return { x: a.x, y: a.y, distSq: px * px + py * py };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const distX = p.x - projX;
  const distY = p.y - projY;
  return { x: projX, y: projY, distSq: distX * distX + distY * distY };
}

function pointToSegmentDistSq(p: Vec2, a: Vec2, b: Vec2): number {
  return closestPointOnSegment(p, a, b).distSq;
}

interface VehicleKinematics {
  vx: number;
  vy: number;
  steerSmoothed: number;
}

export abstract class BaseRaceRoom extends Room<RaceState> {
  protected abstract readonly gameSlug: GameSlug;

  override maxClients = 6;

  private players = new Map<string, PlayerRuntime>();
  private bots = new Map<string, BotRuntime>();
  private miniTurboTimers = new Map<string, number>();
  private kinematics = new Map<string, VehicleKinematics>();
  private botFillTimer: ReturnType<typeof setTimeout> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private raceStartedAt: Date | null = null;
  private botCounter = 0;

  protected get track(): TrackConfig {
    return getTrackConfig(this.state?.mapId ?? 'coastal-highway', this.gameSlug);
  }

  protected get physics(): VehiclePhysicsConfig {
    return VEHICLE_PHYSICS[this.gameSlug];
  }

  override onCreate(options?: Partial<JoinRoomOptions>): void {
    const catalogItem = GAME_CATALOG.find((item) => item.slug === this.gameSlug);
    if (catalogItem) {
      this.maxClients = catalogItem.maxPlayers;
    }

    const mapId: MapId =
      typeof options?.mapId === 'string' && options.mapId in MAPS
        ? (options.mapId as MapId)
        : this.gameSlug === 'motor-race'
          ? 'alpine-pass'
          : 'coastal-highway';

    const modeMeta = MODE_CATALOG.find((m) => m.id === options?.mode);
    const mode: GameMode = modeMeta ? modeMeta.id : 'circuit';
    const totalLaps = modeMeta ? modeMeta.laps : LAPS_TO_WIN;

    if (mode === 'time-trial') {
      this.maxClients = 1;
    }

    const state = new RaceState();
    state.gameSlug = this.gameSlug;
    state.mapId = mapId;
    state.mode = mode;
    state.totalLaps = totalLaps;
    state.phase = 'waiting';
    state.countdown = 0;
    state.roomCode =
      typeof options?.roomCode === 'string' && options.roomCode.trim().length > 0
        ? options.roomCode.trim().toUpperCase().slice(0, 6)
        : generateRoomCode();
    this.setState(state);

    void this.setMetadata({
      gameSlug: this.gameSlug,
      roomCode: state.roomCode,
      mapId: state.mapId,
      mode: state.mode
    });

    this.onMessage('input', (client, payload: unknown) => {
      this.handleInputMessage(client, payload);
    });

    this.onMessage('ready', (client) => {
      this.handleReadyMessage(client);
    });

    this.onMessage('rematch', (client) => {
      this.handleRematchMessage(client);
    });

    this.setSimulationInterval((deltaTimeMs) => {
      this.updateSimulation(deltaTimeMs);
    }, SERVER_TICK_MS);
  }

  override onJoin(client: Client, options?: Partial<JoinRoomOptions>): void {
    const spawnIndex = this.state.vehicles.size % this.track.spawnPoints.length;
    const spawn = this.track.spawnPoints[spawnIndex];

    const displayName =
      typeof options?.displayName === 'string' && options.displayName.trim().length > 0
        ? options.displayName.trim().slice(0, 20)
        : `Racer-${client.sessionId.slice(0, 4)}`;

    const vehicleColor =
      typeof options?.vehicleColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(options.vehicleColor)
        ? options.vehicleColor
        : '#3b82f6';

    const vehicle = new VehicleSchema();
    vehicle.sessionId = client.sessionId;
    vehicle.displayName = displayName;
    vehicle.x = spawn.x;
    vehicle.y = spawn.y;
    vehicle.angle = spawn.angle;
    vehicle.speed = 0;
    vehicle.lap = 1;
    vehicle.checkpointIndex = 0;
    vehicle.boostFuel = 100;
    vehicle.isBot = false;
    vehicle.isReady = false;
    vehicle.finished = false;
    vehicle.finishTimeMs = 0;
    vehicle.vehicleColor = vehicleColor;
    vehicle.lastProcessedSeq = 0;

    this.state.vehicles.set(client.sessionId, vehicle);
    this.players.set(client.sessionId, {
      userId: typeof options?.userId === 'string' ? options.userId : null,
      latestInput: { seq: 0, throttle: false, brake: false, steer: 0, boost: false },
      rateWindowStartMs: Date.now(),
      rateCount: 0,
      lapStartMs: 0,
      bestLapMs: null
    });

    if (this.state.mode === 'time-trial') {
      vehicle.isReady = true;
      if (this.state.phase === 'waiting') {
        this.startCountdown();
      }
      return;
    }

    if (this.state.phase === 'waiting' && !this.botFillTimer) {
      this.botFillTimer = setTimeout(() => {
        this.botFillTimer = null;
        if (this.state.phase === 'waiting' && this.players.size > 0) {
          this.fillWithBots(4);
          this.startCountdown();
        }
      }, BOT_FILL_WAIT_MS);
    }
  }

  override async onLeave(client: Client, consented: boolean): Promise<void> {
    const canReconnect =
      !consented && (this.state.phase === 'countdown' || this.state.phase === 'racing');

    if (canReconnect) {
      try {
        await this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
        return;
      } catch {
        // Reconnection timed out; fall through to remove player.
      }
    }

    this.state.vehicles.delete(client.sessionId);
    this.players.delete(client.sessionId);
    this.kinematics.delete(client.sessionId);
    this.miniTurboTimers.delete(client.sessionId);

    if (this.players.size === 0) {
      this.clearTimers();
    }
  }

  override onDispose(): void {
    this.clearTimers();
  }

  private clearTimers(): void {
    if (this.botFillTimer) {
      clearTimeout(this.botFillTimer);
      this.botFillTimer = null;
    }
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private handleInputMessage(client: Client, payload: unknown): void {
    if (this.state.phase !== 'racing') {
      return;
    }

    const runtime = this.players.get(client.sessionId);
    if (!runtime) {
      return;
    }

    const now = Date.now();
    if (now - runtime.rateWindowStartMs >= 1000) {
      runtime.rateWindowStartMs = now;
      runtime.rateCount = 0;
    }
    runtime.rateCount += 1;
    if (runtime.rateCount > MAX_INPUT_RATE_PER_SEC) {
      return;
    }

    if (Array.isArray(payload)) {
      const seq =
        typeof payload[0] === 'number' && Number.isFinite(payload[0])
          ? Math.max(0, Math.floor(payload[0]))
          : runtime.latestInput.seq;
      const flags =
        typeof payload[2] === 'number' && Number.isFinite(payload[2])
          ? Math.floor(payload[2])
          : 0;
      const rawSteer =
        typeof payload[3] === 'number' && Number.isFinite(payload[3])
          ? payload[3] / 1000
          : 0;
      runtime.latestInput = {
        seq,
        throttle: Boolean(flags & 1),
        brake: Boolean(flags & 2),
        steer: Math.max(-1, Math.min(1, rawSteer)),
        boost: Boolean(flags & 4),
        drift: Boolean(flags & 8)
      };
      return;
    }

    if (typeof payload !== 'object' || payload === null) {
      return;
    }

    const raw = payload as Record<string, unknown>;
    const seq =
      typeof raw.seq === 'number' && Number.isFinite(raw.seq)
        ? Math.max(0, Math.floor(raw.seq))
        : runtime.latestInput.seq;
    const rawSteer = typeof raw.steer === 'number' && Number.isFinite(raw.steer) ? raw.steer : 0;
    const steer = Math.max(-1, Math.min(1, rawSteer));

    runtime.latestInput = {
      seq,
      throttle: Boolean(raw.throttle),
      brake: Boolean(raw.brake),
      steer,
      boost: Boolean(raw.boost),
      drift: Boolean(raw.drift)
    };
  }

  private handleReadyMessage(client: Client): void {
    if (this.state.phase !== 'waiting') {
      return;
    }

    const vehicle = this.state.vehicles.get(client.sessionId);
    if (!vehicle) {
      return;
    }

    vehicle.isReady = !vehicle.isReady;

    const humanVehicles: VehicleSchema[] = [];
    this.state.vehicles.forEach((v) => {
      if (!v.isBot) {
        humanVehicles.push(v);
      }
    });

    const allHumansReady =
      humanVehicles.length > 0 && humanVehicles.every((v) => v.isReady);

    if (allHumansReady) {
      if (this.state.mode !== 'time-trial' && this.state.vehicles.size < 2) {
        this.fillWithBots(4);
      }
      this.startCountdown();
    }
  }

  private handleRematchMessage(_client: Client): void {
    if (this.state.phase !== 'finished') {
      return;
    }

    this.resetForRematch();
  }

  private fillWithBots(targetTotal: number): void {
    const clampedTarget = Math.min(this.maxClients, targetTotal);
    while (this.state.vehicles.size < clampedTarget) {
      const botIndex = this.botCounter;
      this.botCounter += 1;
      const botId = `bot-${botIndex + 1}`;
      const spawnIndex = this.state.vehicles.size % this.track.spawnPoints.length;
      const spawn = this.track.spawnPoints[spawnIndex];

      const bot = new VehicleSchema();
      bot.sessionId = botId;
      bot.displayName = BOT_NAMES[botIndex % BOT_NAMES.length];
      bot.x = spawn.x;
      bot.y = spawn.y;
      bot.angle = spawn.angle;
      bot.speed = 0;
      bot.lap = 1;
      bot.checkpointIndex = 0;
      bot.boostFuel = 100;
      bot.isBot = true;
      bot.isReady = true;
      bot.finished = false;
      bot.finishTimeMs = 0;
      bot.vehicleColor = BOT_COLORS[botIndex % BOT_COLORS.length];

      this.state.vehicles.set(botId, bot);
      this.bots.set(botId, {
        waypointIndex: 1,
        laneOffset: ((botIndex % 3) - 1) * 22,
        lapStartMs: 0,
        bestLapMs: null
      });
    }
  }

  private startCountdown(): void {
    if (this.state.phase !== 'waiting') {
      return;
    }

    this.clearTimers();
    void this.lock();
    this.state.phase = 'countdown';
    this.state.countdown = COUNTDOWN_SECONDS;
    this.broadcast('countdown', { countdown: this.state.countdown });

    this.countdownTimer = setInterval(() => {
      this.state.countdown -= 1;
      if (this.state.countdown > 0) {
        this.broadcast('countdown', { countdown: this.state.countdown });
        return;
      }

      if (this.countdownTimer) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
      }

      this.state.phase = 'racing';
      this.state.elapsedMs = 0;
      this.raceStartedAt = new Date();
      const now = Date.now();
      this.players.forEach((p) => {
        p.lapStartMs = now;
        p.bestLapMs = null;
      });
      this.bots.forEach((b) => {
        b.lapStartMs = now;
        b.bestLapMs = null;
      });

      this.broadcast('race_start', { startedAt: now });
    }, 1000);
  }

  private resetForRematch(): void {
    this.clearTimers();
    void this.unlock();

    let index = 0;
    this.state.vehicles.forEach((vehicle) => {
      const spawn = this.track.spawnPoints[index % this.track.spawnPoints.length];
      index += 1;

      vehicle.x = spawn.x;
      vehicle.y = spawn.y;
      vehicle.angle = spawn.angle;
      vehicle.speed = 0;
      vehicle.lap = 1;
      vehicle.checkpointIndex = 0;
      vehicle.boostFuel = 100;
      vehicle.finished = false;
      vehicle.finishTimeMs = 0;
      vehicle.isReady = vehicle.isBot;
      vehicle.lastProcessedSeq = 0;
      vehicle.isDrifting = false;
      vehicle.driftCharge = 0;
      this.miniTurboTimers.delete(vehicle.sessionId);
      this.kinematics.set(vehicle.sessionId, { vx: 0, vy: 0, steerSmoothed: 0 });

      const player = this.players.get(vehicle.sessionId);
      if (player) {
        player.latestInput = { seq: 0, throttle: false, brake: false, steer: 0, boost: false };
        player.bestLapMs = null;
      }

      const bot = this.bots.get(vehicle.sessionId);
      if (bot) {
        bot.waypointIndex = 1;
        bot.bestLapMs = null;
      }
    });

    this.state.phase = 'waiting';
    this.state.countdown = 0;
    this.state.elapsedMs = 0;
    this.startCountdown();
  }

  private updateSimulation(deltaTimeMs: number): void {
    if (this.state.phase !== 'racing') {
      return;
    }

    const dt = Math.min(deltaTimeMs, 100) / 1000;
    this.state.elapsedMs += deltaTimeMs;

    this.state.vehicles.forEach((vehicle) => {
      if (vehicle.finished) {
        return;
      }

      let input: PlayerInput;
      if (vehicle.isBot) {
        input = this.computeBotInput(vehicle);
      } else {
        const runtime = this.players.get(vehicle.sessionId);
        input = runtime
          ? runtime.latestInput
          : { seq: 0, throttle: false, brake: false, steer: 0, boost: false };
        vehicle.lastProcessedSeq = input.seq;
      }

      this.stepVehiclePhysics(vehicle, input, dt);
      this.onAfterVehicleStep(vehicle, dt);
      this.applyOuterBarrier(vehicle);
    });

    this.resolveVehicleCollisions();

    this.state.vehicles.forEach((vehicle) => {
      if (!vehicle.finished) {
        this.applyOuterBarrier(vehicle);
        this.checkCheckpoints(vehicle);
      }
    });

    this.checkRaceCompletion();
  }

  private applyOuterBarrier(vehicle: VehicleSchema): void {
    const waypoints = this.track.waypoints;
    const maxCorridorDist = this.track.roadWidth / 2 + 75;
    let bounced = false;

    if (waypoints.length >= 2) {
      const pos = { x: vehicle.x, y: vehicle.y };
      let bestDistSq = Infinity;
      let bestProjX = vehicle.x;
      let bestProjY = vehicle.y;

      for (let i = 0; i < waypoints.length; i++) {
        const a = waypoints[i];
        const b = waypoints[(i + 1) % waypoints.length];
        const hit = closestPointOnSegment(pos, a, b);
        if (hit.distSq < bestDistSq) {
          bestDistSq = hit.distSq;
          bestProjX = hit.x;
          bestProjY = hit.y;
        }
      }

      if (bestDistSq > maxCorridorDist * maxCorridorDist) {
        const dist = Math.sqrt(bestDistSq);
        const nx = (vehicle.x - bestProjX) / dist;
        const ny = (vehicle.y - bestProjY) / dist;
        vehicle.x = bestProjX + nx * maxCorridorDist;
        vehicle.y = bestProjY + ny * maxCorridorDist;
        bounced = true;
      }
    }

    const minX = 24;
    const maxX = this.track.worldWidth - 24;
    const minY = 24;
    const maxY = this.track.worldHeight - 24;

    if (vehicle.x < minX) {
      vehicle.x = minX;
      bounced = true;
    } else if (vehicle.x > maxX) {
      vehicle.x = maxX;
      bounced = true;
    }

    if (vehicle.y < minY) {
      vehicle.y = minY;
      bounced = true;
    } else if (vehicle.y > maxY) {
      vehicle.y = maxY;
      bounced = true;
    }

    if (bounced) {
      vehicle.speed *= 0.65;
      const kin = this.kinematics.get(vehicle.sessionId);
      if (kin) {
        kin.vx *= 0.65;
        kin.vy *= 0.65;
      }
    }
  }

  private resolveVehicleCollisions(): void {
    const active: VehicleSchema[] = [];
    this.state.vehicles.forEach((v) => {
      if (!v.finished) {
        active.push(v);
      }
    });

    const radius = this.gameSlug === 'motor-race' ? 16 : 20;
    const minDist = radius * 2;
    const minDistSq = minDist * minDist;
    const restitution = 0.65;
    const phys = this.physics;

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDistSq) {
          continue;
        }

        let dist = Math.sqrt(distSq);
        let nx = 1;
        let ny = 0;
        if (dist > 0.001) {
          nx = dx / dist;
          ny = dy / dist;
        } else {
          dist = 0;
        }

        // Push apart symmetrically
        const overlap = (minDist - dist) * 0.5 + 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        // Elastic impulse + speed dampening
        let vax = Math.cos(a.angle) * a.speed;
        let vay = Math.sin(a.angle) * a.speed;
        let vbx = Math.cos(b.angle) * b.speed;
        let vby = Math.sin(b.angle) * b.speed;

        const relVn = (vbx - vax) * nx + (vby - vay) * ny;
        if (relVn < 0) {
          const impulse = -(1 + restitution) * relVn * 0.5;
          vax -= impulse * nx;
          vay -= impulse * ny;
          vbx += impulse * nx;
          vby += impulse * ny;

          const aForward = vax * Math.cos(a.angle) + vay * Math.sin(a.angle);
          const bForward = vbx * Math.cos(b.angle) + vby * Math.sin(b.angle);

          a.speed = Math.max(
            -phys.reverseMaxSpeed,
            Math.min(phys.maxSpeed * phys.boostMultiplier, aForward * 0.88)
          );
          b.speed = Math.max(
            -phys.reverseMaxSpeed,
            Math.min(phys.maxSpeed * phys.boostMultiplier, bForward * 0.88)
          );

          const kinA = this.kinematics.get(a.sessionId);
          if (kinA) {
            kinA.vx = vax * 0.88;
            kinA.vy = vay * 0.88;
          }
          const kinB = this.kinematics.get(b.sessionId);
          if (kinB) {
            kinB.vx = vbx * 0.88;
            kinB.vy = vby * 0.88;
          }
        }
      }
    }
  }

  protected isOnTrack(x: number, y: number): boolean {
    const waypoints = this.track.waypoints;
    if (waypoints.length < 2) {
      return true;
    }

    const halfRoad = this.track.roadWidth / 2;
    const halfRoadSq = halfRoad * halfRoad;
    const pos = { x, y };

    for (let i = 0; i < waypoints.length; i++) {
      const a = waypoints[i];
      const b = waypoints[(i + 1) % waypoints.length];
      if (pointToSegmentDistSq(pos, a, b) <= halfRoadSq) {
        return true;
      }
    }
    return false;
  }

  protected stepVehiclePhysics(vehicle: VehicleSchema, input: PlayerInput, dt: number): void {
    const phys = this.physics;
    const onTrack = this.isOnTrack(vehicle.x, vehicle.y);
    const surfaceMult = onTrack ? 1 : phys.offTrackMultiplier;

    let kin = this.kinematics.get(vehicle.sessionId);
    if (!kin) {
      kin = {
        vx: Math.cos(vehicle.angle) * vehicle.speed,
        vy: Math.sin(vehicle.angle) * vehicle.speed,
        steerSmoothed: 0
      };
      this.kinematics.set(vehicle.sessionId, kin);
    }

    // Progressive steering ramp (smooth buildup and faster return to center)
    const rampRate = input.steer === 0 ? phys.steerRampRate * 1.4 : phys.steerRampRate;
    const steerDelta = input.steer - kin.steerSmoothed;
    const maxStep = rampRate * dt;
    if (Math.abs(steerDelta) <= maxStep) {
      kin.steerSmoothed = input.steer;
    } else {
      kin.steerSmoothed += Math.sign(steerDelta) * maxStep;
    }

    // Decompose current velocity into forward & lateral components
    let fx = Math.cos(vehicle.angle);
    let fy = Math.sin(vehicle.angle);
    let rx = -fy;
    let ry = fx;

    let forwardSpeed = kin.vx * fx + kin.vy * fy;
    let lateralSpeed = kin.vx * rx + kin.vy * ry;

    const wantsDrift = Boolean(input.drift) && input.throttle && !input.brake;
    const canDrift =
      wantsDrift &&
      forwardSpeed >= phys.maxSpeed * 0.35 &&
      (Math.abs(input.steer) > 0.15 || vehicle.isDrifting);

    if (canDrift) {
      vehicle.isDrifting = true;
      vehicle.driftCharge = Math.min(100, vehicle.driftCharge + 55 * dt);
      vehicle.boostFuel = Math.min(100, vehicle.boostFuel + phys.driftNitroGainPerSec * dt);
    } else if (vehicle.isDrifting) {
      if (vehicle.driftCharge >= phys.miniTurboThreshold && input.throttle && !input.brake) {
        this.miniTurboTimers.set(vehicle.sessionId, 0.9);
      }
      vehicle.isDrifting = false;
      vehicle.driftCharge = 0;
    }

    let miniTurboMult = 1;
    const miniTurboRemaining = this.miniTurboTimers.get(vehicle.sessionId) ?? 0;
    if (miniTurboRemaining > 0) {
      const nextRemaining = Math.max(0, miniTurboRemaining - dt);
      if (nextRemaining > 0) {
        this.miniTurboTimers.set(vehicle.sessionId, nextRemaining);
      } else {
        this.miniTurboTimers.delete(vehicle.sessionId);
      }
      if (input.throttle && !input.brake) {
        miniTurboMult = phys.miniTurboBoostMultiplier;
      }
    }

    const isBoosting = input.boost && input.throttle && vehicle.boostFuel > 0;
    if (isBoosting) {
      vehicle.boostFuel = Math.max(0, vehicle.boostFuel - phys.boostDrainPerSec * dt);
    } else if (!vehicle.isDrifting) {
      vehicle.boostFuel = Math.min(100, vehicle.boostFuel + phys.boostRegenPerSec * dt);
    }

    const boostMult = Math.max(isBoosting ? phys.boostMultiplier : 1, miniTurboMult);
    const driftSpeedMult = vehicle.isDrifting && boostMult === 1 ? phys.driftSpeedRetention : 1;
    const effectiveMaxSpeed = phys.maxSpeed * surfaceMult * boostMult * driftSpeedMult;

    // Torque curve + aerodynamic drag (k * v^2) + rolling resistance
    const speedFactor = Math.min(1, Math.abs(forwardSpeed) / Math.max(1, effectiveMaxSpeed));
    const torqueScale = 1.25 - 0.55 * speedFactor;
    const aeroDrag = phys.aeroDragCoeff * forwardSpeed * Math.abs(forwardSpeed);
    const rollingRes =
      Math.abs(forwardSpeed) > 1
        ? Math.sign(forwardSpeed) * phys.rollingResistance * (onTrack ? 1 : 2.2)
        : 0;

    if (vehicle.isDrifting) {
      const targetDriftSpeed = phys.maxSpeed * surfaceMult * phys.driftSpeedRetention;
      if (forwardSpeed < targetDriftSpeed && input.throttle) {
        forwardSpeed += phys.acceleration * 0.85 * torqueScale * dt;
      } else if (forwardSpeed > effectiveMaxSpeed) {
        forwardSpeed = Math.max(effectiveMaxSpeed, forwardSpeed - phys.friction * 0.7 * dt);
      }
    } else if (input.throttle) {
      forwardSpeed += (phys.acceleration * boostMult * torqueScale - aeroDrag * 0.35 - rollingRes * 0.25) * dt;
    } else if (input.brake) {
      if (forwardSpeed > 0) {
        forwardSpeed -= (phys.brakeDeceleration + aeroDrag + rollingRes) * dt;
      } else {
        forwardSpeed -= phys.acceleration * 0.6 * dt;
      }
    } else {
      const totalCoastDecel = aeroDrag + rollingRes;
      if (forwardSpeed > 0) {
        forwardSpeed = Math.max(0, forwardSpeed - totalCoastDecel * dt);
      } else if (forwardSpeed < 0) {
        forwardSpeed = Math.min(0, forwardSpeed - totalCoastDecel * dt);
      }
    }

    if (!onTrack && forwardSpeed > effectiveMaxSpeed) {
      forwardSpeed = Math.max(effectiveMaxSpeed, forwardSpeed - phys.friction * 1.4 * dt);
    }

    const hardCap = phys.maxSpeed * Math.max(boostMult, 1.3);
    forwardSpeed = Math.max(-phys.reverseMaxSpeed, Math.min(hardCap, forwardSpeed));

    // Bicycle / Ackermann steering (v * tan(delta) / wheelbase) with high-speed understeer
    const highSpeedUndersteer = vehicle.isDrifting
      ? 1
      : 1 - 0.25 * Math.min(1, Math.abs(forwardSpeed) / phys.maxSpeed);
    const turnMult = vehicle.isDrifting ? phys.driftTurnMultiplier : 1;
    const steerAngle = kin.steerSmoothed * phys.maxSteerAngleRad * turnMult * highSpeedUndersteer;
    const angularVel = (forwardSpeed * Math.tan(steerAngle)) / phys.wheelbase;
    vehicle.angle = normalizeAngle(vehicle.angle + angularVel * dt);

    // Recompute basis after turning & apply centrifugal load transfer + tire slip
    fx = Math.cos(vehicle.angle);
    fy = Math.sin(vehicle.angle);
    rx = -fy;
    ry = fx;

    const centrifugalAccel = Math.abs(forwardSpeed * angularVel);
    const slipLoadFactor = 1 / (1 + centrifugalAccel * phys.weightTransferCoeff * 0.0012);
    const grip =
      (vehicle.isDrifting ? phys.driftLateralGrip : phys.lateralGrip) *
      (onTrack ? 1 : 0.75) *
      slipLoadFactor;
    lateralSpeed *= Math.exp(-grip * dt);

    // Tire slip scrubs a small amount of forward speed
    const slipDrag = Math.abs(lateralSpeed) * 0.28 * dt;
    if (forwardSpeed > slipDrag) {
      forwardSpeed -= slipDrag;
    }

    kin.vx = fx * forwardSpeed + rx * lateralSpeed;
    kin.vy = fy * forwardSpeed + ry * lateralSpeed;

    vehicle.speed = forwardSpeed;
    vehicle.x += kin.vx * dt;
    vehicle.y += kin.vy * dt;
  }

  protected onAfterVehicleStep(_vehicle: VehicleSchema, _dt: number): void {
    // Hook for subclasses (boost pads, nitro pickups, obstacles).
  }

  private computeBotInput(vehicle: VehicleSchema): PlayerInput {
    const bot = this.bots.get(vehicle.sessionId);
    const waypoints = this.track.waypoints;
    if (!bot || waypoints.length === 0) {
      return { seq: 0, throttle: true, brake: false, steer: 0, boost: false };
    }

    const wp = waypoints[bot.waypointIndex % waypoints.length];
    const targetX = wp.x + bot.laneOffset;
    const targetY = wp.y + bot.laneOffset;
    const dx = targetX - vehicle.x;
    const dy = targetY - vehicle.y;
    const distSq = dx * dx + dy * dy;

    if (distSq < 95 * 95) {
      bot.waypointIndex = (bot.waypointIndex + 1) % waypoints.length;
    }

    const targetAngle = Math.atan2(dy, dx);
    const diff = normalizeAngle(targetAngle - vehicle.angle);
    const steer: -1 | 0 | 1 = diff < -0.12 ? -1 : diff > 0.12 ? 1 : 0;
    const shouldBrake = Math.abs(diff) > 1.25 && vehicle.speed > this.physics.maxSpeed * 0.65;
    const shouldBoost = Math.abs(diff) < 0.25 && vehicle.boostFuel > 40;

    return {
      seq: 0,
      throttle: !shouldBrake,
      brake: shouldBrake,
      steer,
      boost: shouldBoost
    };
  }

  private checkCheckpoints(vehicle: VehicleSchema): void {
    const checkpoints = this.track.checkpoints;
    if (checkpoints.length === 0) {
      return;
    }

    const cp = checkpoints[vehicle.checkpointIndex];
    if (!cp) {
      return;
    }

    const margin = 24;
    const insideX = Math.abs(vehicle.x - cp.x) <= cp.width / 2 + margin;
    const insideY = Math.abs(vehicle.y - cp.y) <= cp.height / 2 + margin;

    if (!insideX || !insideY) {
      return;
    }

    vehicle.checkpointIndex += 1;
    if (vehicle.checkpointIndex < checkpoints.length) {
      return;
    }

    vehicle.checkpointIndex = 0;
    const now = Date.now();
    const player = this.players.get(vehicle.sessionId);
    const bot = this.bots.get(vehicle.sessionId);

    let lapTimeMs = 0;
    if (player) {
      lapTimeMs = now - player.lapStartMs;
      player.lapStartMs = now;
      if (player.bestLapMs === null || lapTimeMs < player.bestLapMs) {
        player.bestLapMs = lapTimeMs;
      }
    } else if (bot) {
      lapTimeMs = now - bot.lapStartMs;
      bot.lapStartMs = now;
      if (bot.bestLapMs === null || lapTimeMs < bot.bestLapMs) {
        bot.bestLapMs = lapTimeMs;
      }
    }

    this.broadcast('lap_completed', {
      sessionId: vehicle.sessionId,
      lap: vehicle.lap,
      lapTimeMs
    });

    if (vehicle.lap >= this.state.totalLaps) {
      vehicle.finished = true;
      vehicle.finishTimeMs = Math.round(this.state.elapsedMs);
    } else {
      vehicle.lap += 1;
    }
  }

  private checkRaceCompletion(): void {
    let humanCount = 0;
    let humansFinished = 0;

    this.state.vehicles.forEach((v) => {
      if (!v.isBot) {
        humanCount += 1;
        if (v.finished) {
          humansFinished += 1;
        }
      }
    });

    if (humanCount === 0 || humansFinished < humanCount) {
      return;
    }

    this.state.phase = 'finished';

    const allVehicles: VehicleSchema[] = [];
    this.state.vehicles.forEach((v) => allVehicles.push(v));

    allVehicles.sort((a, b) => {
      if (a.finished && b.finished) {
        return a.finishTimeMs - b.finishTimeMs;
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.lap !== b.lap) return b.lap - a.lap;
      return b.checkpointIndex - a.checkpointIndex;
    });

    const results: MatchResultPayload[] = allVehicles.map((v, idx) => {
      const player = this.players.get(v.sessionId);
      const bot = this.bots.get(v.sessionId);
      return {
        sessionId: v.sessionId,
        userId: player?.userId ?? null,
        displayName: v.displayName,
        placement: idx + 1,
        finishTimeMs: v.finished ? v.finishTimeMs : Math.round(this.state.elapsedMs),
        bestLapMs: player?.bestLapMs ?? bot?.bestLapMs ?? null,
        isBot: v.isBot
      };
    });

    this.broadcast('race_finished', {
      phase: 'finished',
      results
    });

    void recordMatchResults({
      gameSlug: this.gameSlug,
      roomCode: this.state.roomCode,
      startedAt: this.raceStartedAt ?? new Date(),
      endedAt: new Date(),
      results
    });
  }
}
