'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import type { Room } from 'colyseus.js';
import {
  ArrowLeft,
  Copy,
  Check,
  Loader2,
  RefreshCw,
  Wifi,
  WifiOff,
  Users,
  Trophy,
  Flame,
  Gauge,
  RotateCcw
} from 'lucide-react';
import {
  GAME_CATALOG,
  LAPS_TO_WIN,
  type GameSlug,
  type MatchResultPayload,
  type RaceFinishedEvent,
  type RoomPhase
} from '@gamehub/shared';
import { GameCanvas } from '@/components/GameCanvas';
import { TouchControls, type TouchInputState } from '@/components/TouchControls';
import { connectToGameRoom } from '@/lib/colyseus';
import { getSavedNickname, getSavedVehicleColor } from '@/lib/player';
import { getCurrentUser } from '@/lib/supabase';

interface RoomPlayerSummary {
  sessionId: string;
  displayName: string;
  isReady: boolean;
  isBot: boolean;
}

interface HudSnapshot {
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  speed: number;
  boostFuel: number;
  phase: RoomPhase;
  countdown: number;
  isDrifting?: boolean;
  driftCharge?: number;
}

function formatOrdinal(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

function formatTimeMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return '—';
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function GameRoomContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const slug = params.slug as GameSlug;
  const game = GAME_CATALOG.find((g) => g.slug === slug);

  const mode = searchParams.get('mode') ?? 'quick';
  const roomCode = searchParams.get('code')?.toUpperCase() ?? undefined;

  const [statusMessage, setStatusMessage] = useState<string>(
    'Connecting to game server...'
  );
  const [connectionState, setConnectionState] = useState<
    'connecting' | 'connected' | 'error'
  >('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [phase, setPhase] = useState<RoomPhase>('waiting');
  const [players, setPlayers] = useState<RoomPlayerSummary[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [connectedRoomKey, setConnectedRoomKey] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    lap: 1,
    totalLaps: LAPS_TO_WIN,
    position: 1,
    totalRacers: 1,
    speed: 0,
    boostFuel: 100,
    phase: 'waiting',
    countdown: 0
  });
  const [raceResults, setRaceResults] = useState<MatchResultPayload[] | null>(null);

  const roomRef = useRef<Room | null>(null);
  const touchInputRef = useRef<TouchInputState>({
    throttle: false,
    brake: false,
    steer: 0,
    boost: false,
    drift: false
  });

  useEffect(() => {
    if (!game) return;

    const controller = new AbortController();
    let activeRoom: Room | null = null;

    async function join() {
      setConnectionState('connecting');
      setConnectedRoomKey(null);
      setErrorMessage(null);
      setRaceResults(null);
      setIsReady(false);
      setStatusMessage('Connecting to game server...');

      try {
        const user = await getCurrentUser();
        const displayName = getSavedNickname();
        const vehicleColor = getSavedVehicleColor();

        const room = await connectToGameRoom(
          {
            gameSlug: slug,
            displayName,
            userId: user?.id ?? null,
            roomCode: mode === 'private' ? roomCode : undefined,
            vehicleColor
          },
          {
            onStatus: (msg) => setStatusMessage(msg),
            signal: controller.signal
          }
        );

        if (controller.signal.aborted) {
          await room.leave();
          return;
        }

        activeRoom = room;
        roomRef.current = room;
        setConnectionState('connected');
        setConnectedRoomKey(`${room.roomId}-${Date.now()}`);
        setStatusMessage('Connected to room');

        room.onStateChange((state: Record<string, unknown>) => {
          const nextPhase = state.phase as RoomPhase | undefined;
          if (nextPhase) {
            setPhase(nextPhase);
            if (nextPhase === 'waiting' || nextPhase === 'countdown') {
              setRaceResults(null);
            }
          }

          const vehicles = state.vehicles as
            | Map<string, Record<string, unknown>>
            | undefined;
          if (vehicles && typeof vehicles.forEach === 'function') {
            const list: RoomPlayerSummary[] = [];
            vehicles.forEach((v, id) => {
              list.push({
                sessionId: id,
                displayName: String(v.displayName ?? 'Racer'),
                isReady: Boolean(v.isReady),
                isBot: Boolean(v.isBot)
              });
            });
            setPlayers(list);
          }
        });

        room.onLeave(() => {
          if (!controller.signal.aborted) {
            setConnectionState('error');
            setErrorMessage('Disconnected from game room.');
          }
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setConnectionState('error');
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to connect to game server.'
        );
      }
    }

    join();

    return () => {
      controller.abort();
      if (activeRoom) {
        activeRoom.leave();
      }
      roomRef.current = null;
    };
  }, [game, slug, mode, roomCode, retryToken]);

  const handleCanvasMount = useCallback(
    (container: HTMLDivElement) => {
      const room = roomRef.current;
      if (!room) return;

      let destroyed = false;
      let cleanupGame: (() => void) | undefined;

      const callbacks = {
        onHudUpdate: (nextHud: HudSnapshot) => {
          setHud(nextHud);
        },
        onCountdown: (countdown: number) => {
          setHud((prev) => ({ ...prev, phase: 'countdown', countdown }));
        },
        onRaceStart: () => {
          setHud((prev) => ({ ...prev, phase: 'racing', countdown: 0 }));
          setRaceResults(null);
        },
        onRaceFinished: (event: RaceFinishedEvent) => {
          setPhase(event.phase);
          setRaceResults(event.results);
        }
      };

      (async () => {
        if (slug === 'car-race') {
          const { mountCarRace } = await import('@/games/car-race');
          if (destroyed) return;
          cleanupGame = mountCarRace({
            container,
            room,
            touchInputRef,
            callbacks
          });
        } else if (slug === 'motor-race') {
          const { mountMotorRaceGame } = await import('@/games/motor-race');
          if (destroyed) return;
          cleanupGame = mountMotorRaceGame({
            container,
            room,
            touchInputRef,
            callbacks
          });
        }
      })();

      return () => {
        destroyed = true;
        cleanupGame?.();
      };
    },
    [slug]
  );

  function handleToggleReady() {
    if (!roomRef.current) return;
    const next = !isReady;
    setIsReady(next);
    roomRef.current.send('ready', { isReady: next });
  }

  function handleRematch() {
    if (!roomRef.current) return;
    setRaceResults(null);
    setIsReady(false);
    roomRef.current.send('rematch');
  }

  async function handleCopyCode() {
    if (!roomCode) return;
    await navigator.clipboard.writeText(roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  if (!game) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070b14] p-6 text-center">
        <h1 className="text-2xl font-bold text-white">Game not found</h1>
        <p className="mt-2 text-sm text-slate-400">
          The requested mini-game does not exist in the catalog.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Arcade
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-[#070b14] text-white">
      {/* Top Room Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950/90 px-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Lobby
          </Link>
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: game.accentColor }}
            />
            <span className="text-sm font-bold">{game.name}</span>
          </div>
          {mode === 'private' && roomCode && (
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/30 bg-orange-500/10 px-2.5 py-1 text-xs font-mono font-bold tracking-wider text-orange-300 hover:bg-orange-500/20"
              title="Copy room code"
            >
              {roomCode}
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 sm:inline-flex">
            <Users className="h-3.5 w-3.5 text-blue-400" />
            {players.length}/{game.maxPlayers}
          </span>

          <span className="rounded-full border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium uppercase tracking-wider text-slate-300">
            {phase}
          </span>

          {connectionState === 'connected' ? (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
              <Wifi className="h-3.5 w-3.5" />
              Live
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-amber-400">
              <WifiOff className="h-3.5 w-3.5" />
              Offline
            </span>
          )}

          {connectionState === 'connected' && phase === 'waiting' && (
            <button
              type="button"
              onClick={handleToggleReady}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                isReady
                  ? 'bg-emerald-600 text-white'
                  : 'bg-blue-600 text-white hover:bg-blue-500'
              }`}
            >
              {isReady ? 'Ready!' : 'Ready Up'}
            </button>
          )}
        </div>
      </header>

      {/* Main Viewport */}
      <div className="relative flex-1 overflow-hidden">
        {connectedRoomKey ? (
          <GameCanvas key={connectedRoomKey} onMount={handleCanvasMount} />
        ) : (
          <div className="h-full w-full bg-slate-950" />
        )}

        {/* Low-Frequency Race HUD */}
        {connectionState === 'connected' && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-3 sm:p-4">
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/75 px-3.5 py-2 backdrop-blur-md">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Pos
                </p>
                <p className="text-lg font-extrabold leading-tight text-white">
                  {formatOrdinal(hud.position)}
                  <span className="text-xs font-medium text-slate-400">
                    /{hud.totalRacers}
                  </span>
                </p>
              </div>
              <div className="h-7 w-px bg-slate-800" />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Lap
                </p>
                <p className="text-lg font-extrabold leading-tight text-white">
                  {Math.min(hud.lap, hud.totalLaps)}
                  <span className="text-xs font-medium text-slate-400">
                    /{hud.totalLaps}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-950/75 px-3.5 py-2 backdrop-blur-md">
              <div className="flex items-center gap-1.5">
                <Gauge className="h-4 w-4 text-blue-400" />
                <span className="font-mono text-sm font-bold text-white">
                  {Math.round(hud.speed)}
                </span>
                <span className="text-[10px] text-slate-400">km/h</span>
              </div>
              <div className="h-5 w-px bg-slate-800" />
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-400" />
                <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-100"
                    style={{
                      width: `${Math.max(0, Math.min(100, hud.boostFuel))}%`
                    }}
                  />
                </div>
              </div>
              {hud.isDrifting && (
                <>
                  <div className="h-5 w-px bg-slate-800" />
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                      (hud.driftCharge ?? 0) >= 45
                        ? 'bg-amber-500/25 text-amber-300'
                        : 'bg-cyan-500/20 text-cyan-300'
                    }`}
                  >
                    {(hud.driftCharge ?? 0) >= 45 ? 'Mini-Turbo!' : 'Drifting'}
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Desktop Keyboard Hint */}
        {connectionState === 'connected' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 hidden justify-center md:flex">
            <div className="rounded-full border border-slate-800/80 bg-slate-950/70 px-4 py-1 text-[11px] font-medium text-slate-400 backdrop-blur-md">
              <span className="text-slate-200">WASD / Arrows</span> Drive •{' '}
              <span className="text-slate-200">Space</span> Boost •{' '}
              <span className="text-cyan-300">Shift</span> or{' '}
              <span className="text-cyan-300">Brake + Steer</span> Drift
            </div>
          </div>
        )}

        {/* Countdown Overlay */}
        {connectionState === 'connected' &&
          hud.phase === 'countdown' &&
          hud.countdown > 0 && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <div className="rounded-3xl border border-white/10 bg-slate-950/70 px-10 py-6 text-center backdrop-blur-md">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                  Get Ready
                </p>
                <p className="mt-1 text-6xl font-black text-white">
                  {hud.countdown}
                </p>
              </div>
            </div>
          )}

        {/* Post-Match Podium Modal */}
        {raceResults && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
              <div className="flex items-center gap-2.5">
                <Trophy className="h-6 w-6 text-amber-400" />
                <h2 className="text-xl font-extrabold text-white">
                  Race Results
                </h2>
              </div>

              <div className="mt-4 space-y-2">
                {raceResults.map((r) => (
                  <div
                    key={r.sessionId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold ${
                          r.placement === 1
                            ? 'bg-amber-500/20 text-amber-300'
                            : r.placement === 2
                              ? 'bg-slate-400/20 text-slate-200'
                              : r.placement === 3
                                ? 'bg-orange-500/20 text-orange-300'
                                : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {formatOrdinal(r.placement)}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-white">
                          {r.displayName}
                          {r.isBot && (
                            <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                              BOT
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Best Lap: {formatTimeMs(r.bestLapMs)}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-emerald-400">
                      {formatTimeMs(r.finishTimeMs)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={handleRematch}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white transition hover:bg-blue-500"
                >
                  <RotateCcw className="h-4 w-4" />
                  Rematch
                </button>
                <Link
                  href="/"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700"
                >
                  Back to Hub
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Connection / Cold-start Overlay */}
        {connectionState !== 'connected' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center shadow-2xl">
              {connectionState === 'connecting' ? (
                <>
                  <Loader2 className="mx-auto h-8 w-8 animate-spin text-blue-400" />
                  <p className="mt-4 text-base font-bold text-white">
                    {statusMessage}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Free-tier servers can take up to 30 seconds to wake from sleep.
                  </p>
                </>
              ) : (
                <>
                  <WifiOff className="mx-auto h-8 w-8 text-red-400" />
                  <p className="mt-4 text-base font-bold text-white">
                    Connection Failed
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {errorMessage ?? 'Unable to reach the game server.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setRetryToken((n) => n + 1)}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Connection
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        <TouchControls inputRef={touchInputRef} />
      </div>
    </div>
  );
}

export default function GamePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#070b14] text-slate-400">
          Loading game lobby...
        </div>
      }
    >
      <GameRoomContent />
    </Suspense>
  );
}
