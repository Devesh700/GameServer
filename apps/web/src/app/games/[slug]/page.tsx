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
  RotateCcw,
  Camera,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2
} from 'lucide-react';
import {
  GAME_CATALOG,
  LAPS_TO_WIN,
  MAP_CATALOG,
  MODE_CATALOG,
  VEHICLE_PHYSICS,
  getGear,
  speedToKmh,
  type GameMode,
  type GameSlug,
  type MapId,
  type MatchResultPayload,
  type RaceFinishedEvent,
  type RoomPhase
} from '@gamehub/shared';
import { GameCanvas } from '@/components/GameCanvas';
import { TouchControls, type TouchInputState } from '@/components/TouchControls';
import {
  DEFAULT_GAME_SETTINGS,
  loadGameSettings,
  saveGameSettings,
  type GameSettings,
  type GraphicsQuality,
  type OrientationMode,
  type SteeringAssistLevel,
  type TouchSteeringMode
} from '@/games/car-race/settings';
import type { WeatherMode, RadarBlip } from '@/games/car-race/types';
import {
  loadPoliceChaseLeaderboard,
  savePoliceChaseScore,
  type ChaseScoreBreakdown,
  type PoliceChaseLeaderboardEntry
} from '@/games/car-race/police/ChaseScoreSystem';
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
  gear?: number | 'R';
  boostFuel: number;
  phase: RoomPhase;
  countdown: number;
  isDrifting?: boolean;
  driftCharge?: number;
  absActive?: boolean;
  tcsActive?: boolean;
  escActive?: boolean;
  health?: number;
  isWrecked?: boolean;
  carName?: string;
  wantedStars?: number;
  lastViolation?: { id: number; title: string; stars: number } | null;
  evadeProgress?: number;
  bustProgress?: number;
  isBusted?: boolean;
  radioChatter?: string | null;
  policeCount?: number;
  chaseScore?: ChaseScoreBreakdown;
  radarBlips?: RadarBlip[];
  playerAngle?: number;
  debugStats?: {
    fps: number;
    frameMs: number;
    drawCalls: number;
    activePolice: number;
    physicsBodies: number;
    quality: string;
  };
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

  const rawMap = searchParams.get('map') as MapId | null;
  const mapInfo =
    MAP_CATALOG.find((m) => m.id === rawMap) ?? MAP_CATALOG[0];
  const mapId = mapInfo.id;

  const rawRaceMode = searchParams.get('raceMode') as GameMode | null;
  const modeInfo =
    MODE_CATALOG.find((m) => m.id === rawRaceMode) ?? MODE_CATALOG[0];
  const raceMode = modeInfo.id;
  const isPoliceChase = raceMode === 'police-chase';
  const isOfflineFreeRoam = raceMode === 'free-roam' || isPoliceChase;

  const rawCar = searchParams.get('car');
  const carId =
    rawCar === 'sedan' || rawCar === 'suv' || rawCar === 'police'
      ? rawCar
      : 'sports';

  const rawWeather = searchParams.get('weather');
  const initialWeather: WeatherMode =
    rawWeather === 'day' ||
    rawWeather === 'dusk' ||
    rawWeather === 'rain'
      ? rawWeather
      : 'night';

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
    totalLaps: modeInfo.laps ?? LAPS_TO_WIN,
    position: 1,
    totalRacers: 1,
    speed: 0,
    boostFuel: 100,
    phase: 'waiting',
    countdown: 0
  });
  const [raceResults, setRaceResults] = useState<MatchResultPayload[] | null>(null);
  const [cameraLabel, setCameraLabel] = useState<string>('Chase');
  const [showSettings, setShowSettings] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [iosFullscreenHint, setIosFullscreenHint] = useState(false);
  const [weather, setWeather] = useState<WeatherMode>(initialWeather);
  const [showDebug, setShowDebug] = useState(false);
  const [showChaseTutorial, setShowChaseTutorial] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !isPoliceChase) return false;
    return window.localStorage.getItem('gamehub_chase_tutorial_seen') !== '1';
  });
  const [chaseLeaderboard, setChaseLeaderboard] = useState<
    PoliceChaseLeaderboardEntry[]
  >(() => (typeof window !== 'undefined' ? loadPoliceChaseLeaderboard() : []));
  const scoreSavedRef = useRef(false);
  const [gameSettings, setGameSettings] = useState<GameSettings>(() =>
    typeof window !== 'undefined' ? loadGameSettings() : DEFAULT_GAME_SETTINGS
  );

  const roomRef = useRef<Room | null>(null);
  const pageRootRef = useRef<HTMLDivElement | null>(null);
  const cameraCycleRef = useRef<(() => string | void) | null>(null);
  const muteSetRef = useRef<((muted: boolean) => void) | null>(null);
  const weatherSetRef = useRef<((w: WeatherMode) => void) | null>(null);
  const restartPursuitRef = useRef<(() => void) | null>(null);
  const calibrateGyroRef = useRef<(() => void) | null>(null);
  const settingsUpdateRef = useRef<
    ((patch: Partial<GameSettings>) => GameSettings) | null
  >(null);
  const touchInputRef = useRef<TouchInputState>({
    throttle: false,
    brake: false,
    steer: 0,
    boost: false,
    drift: false
  });

  useEffect(() => {
    if (!game) return;

    if (isOfflineFreeRoam) {
      roomRef.current = null;
      setErrorMessage(null);
      setRaceResults(null);
      setIsReady(false);
      setPhase('racing');
      setConnectionState('connected');
      setConnectedRoomKey(`free-roam-${slug}-${mapId}`);
      setStatusMessage('Offline Free Roam');
      return;
    }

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
            vehicleColor,
            mapId,
            mode: raceMode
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
          const stateTotalLaps = state.totalLaps as number | undefined;
          if (typeof stateTotalLaps === 'number' && stateTotalLaps > 0) {
            setHud((prev) =>
              prev.totalLaps === stateTotalLaps
                ? prev
                : { ...prev, totalLaps: stateTotalLaps }
            );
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
  }, [game, slug, mode, roomCode, mapId, raceMode, isOfflineFreeRoam, retryToken]);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const active = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

    if (active) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        // Ignore exit errors
      }
      return;
    }

    const el = (pageRootRef.current ?? document.documentElement) as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
    if (!req) {
      setIosFullscreenHint(true);
      setTimeout(() => setIosFullscreenHint(false), 5000);
      return;
    }
    try {
      await req.call(el);
      const orient = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (
        orient &&
        typeof orient.lock === 'function' &&
        window.matchMedia('(pointer: coarse)').matches
      ) {
        const targetLock =
          gameSettings.orientationMode === 'landscape'
            ? 'landscape'
            : gameSettings.orientationMode === 'portrait'
              ? 'portrait'
              : window.innerWidth > window.innerHeight
                ? 'landscape'
                : 'portrait';
        orient.lock(targetLock).catch(() => {});
      }
    } catch {
      setIosFullscreenHint(true);
      setTimeout(() => setIosFullscreenHint(false), 5000);
    }
  }, [gameSettings.orientationMode]);

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.code === 'F3' || e.code === 'Backquote') && !e.repeat) {
        e.preventDefault();
        setShowDebug((v) => !v);
      } else if (e.code === 'KeyF' && !e.repeat) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          void toggleFullscreen();
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [toggleFullscreen]);

  const handleCanvasMount = useCallback(
    (container: HTMLDivElement) => {
      const room = roomRef.current;
      if (!room && !isOfflineFreeRoam) return;

      let destroyed = false;
      let cleanupGame: (() => void) | undefined;

      const callbacks = {
        onHudUpdate: (nextHud: HudSnapshot) => {
          setHud(nextHud);
          const actualQ = nextHud.debugStats?.quality as GraphicsQuality | undefined;
          if (actualQ) {
            setGameSettings((prev) =>
              prev.graphicsQuality === actualQ
                ? prev
                : { ...prev, graphicsQuality: actualQ }
            );
          }
          if (
            nextHud.isBusted &&
            !scoreSavedRef.current &&
            nextHud.chaseScore
          ) {
            scoreSavedRef.current = true;
            const updated = savePoliceChaseScore({
              score: nextHud.chaseScore.totalScore,
              mapName: mapInfo.name,
              carName: nextHud.carName ?? 'Car',
              distanceMeters: nextHud.chaseScore.distanceMeters,
              maxStars: nextHud.wantedStars ?? 1
            });
            setChaseLeaderboard(updated);
          }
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
        },
        onCameraModeChange: (nextMode: string) => {
          setCameraLabel(
            nextMode.charAt(0).toUpperCase() + nextMode.slice(1)
          );
        },
        onReady: (ctrl: {
          cycleCamera: () => string;
          setWeather?: (w: WeatherMode) => void;
          getSettings?: () => GameSettings;
          updateSettings?: (patch: Partial<GameSettings>) => GameSettings;
          setMuted?: (muted: boolean) => void;
          restartPursuit?: () => void;
          calibrateGyro?: () => void;
        }) => {
          cameraCycleRef.current = () => ctrl.cycleCamera();
          if (ctrl.restartPursuit) {
            restartPursuitRef.current = ctrl.restartPursuit;
          }
          if (ctrl.calibrateGyro) {
            calibrateGyroRef.current = ctrl.calibrateGyro;
          }
          if (ctrl.setWeather) {
            weatherSetRef.current = ctrl.setWeather;
          }
          if (ctrl.getSettings) {
            setGameSettings(ctrl.getSettings());
          }
          if (ctrl.updateSettings) {
            settingsUpdateRef.current = ctrl.updateSettings;
          }
          if (ctrl.setMuted) {
            muteSetRef.current = ctrl.setMuted;
          }
        }
      };

      (async () => {
        if (slug === 'car-race') {
          const { mountCarRace } = await import('@/games/car-race');
          if (destroyed) return;
          cleanupGame = mountCarRace({
            container,
            room: isOfflineFreeRoam ? null : room,
            mapId,
            mode: raceMode,
            carId,
            weather: initialWeather,
            touchInputRef,
            callbacks
          });
        } else if (slug === 'motor-race') {
          const { mountMotorRaceGame } = await import('@/games/motor-race');
          if (destroyed) return;
          cleanupGame = mountMotorRaceGame({
            container,
            room: isOfflineFreeRoam ? null : room,
            mapId,
            mode: raceMode,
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
    [slug, mapId, raceMode, carId, initialWeather, isOfflineFreeRoam]
  );

  function handleChangeWeather(nextW: WeatherMode) {
    setWeather(nextW);
    weatherSetRef.current?.(nextW);
  }

  function handleToggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    muteSetRef.current?.(next);
  }

  function handleUpdateSettings(patch: Partial<GameSettings>) {
    if (settingsUpdateRef.current) {
      setGameSettings(settingsUpdateRef.current(patch));
      return;
    }
    setGameSettings((prev) => {
      const next = { ...prev, ...patch };
      saveGameSettings(next);
      return next;
    });
  }

  function handleCycleCamera() {
    if (cameraCycleRef.current) {
      const next = cameraCycleRef.current();
      if (typeof next === 'string' && next.length > 0) {
        setCameraLabel(next.charAt(0).toUpperCase() + next.slice(1));
      }
      return;
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC' }));
  }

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
    <div
      ref={pageRootRef}
      className="flex h-dvh flex-col bg-[#070b14] text-white"
    >
      {/* Top Room Bar */}
      <header
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 'max(0.625rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.625rem, env(safe-area-inset-right))'
        }}
        className="flex min-h-12 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950/90 sm:min-h-14 sm:px-4"
      >
        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white sm:px-3 sm:py-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lobby</span>
          </Link>
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: game.accentColor }}
            />
            <span className="text-sm font-bold">{game.name}</span>
            <span className="hidden rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-cyan-300 sm:inline-block">
              {mapInfo.name} • {modeInfo.name}
            </span>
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

        <div className="flex items-center gap-2 sm:gap-3">
          {connectionState === 'connected' && (
            <>
              <button
                type="button"
                onClick={handleCycleCamera}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-cyan-300 transition hover:bg-slate-800 sm:py-1.5"
                title="Switch Camera (C)"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{cameraLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 sm:py-1.5"
                title="Fullscreen (F)"
                aria-label="Toggle Fullscreen"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 text-cyan-300" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
              {slug === 'car-race' && (
                <>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 sm:py-1.5"
                    title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                  >
                    {isMuted ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSettings((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition sm:py-1.5 ${
                      showSettings
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                    title="Driving Assists & Sensitivity"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Assists</span>
                  </button>
                </>
              )}
            </>
          )}
          {isOfflineFreeRoam ? (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 sm:px-3 sm:text-[11px]">
              FREE ROAM
            </span>
          ) : (
            <>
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
            </>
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

            {/* Asphalt-Style Racing HUD */}
        {connectionState === 'connected' && (
          <>
            {/* Wanted Stars (1–5), Evade/Bust Bar & Radio Chatter */}
            {slug === 'car-race' && (hud.wantedStars ?? 0) > 0 && (
              <div className="pointer-events-none absolute right-3 top-14 z-20 flex flex-col items-end gap-1.5 sm:right-5 sm:top-16">
                <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-slate-950/85 px-3 py-1.5 shadow-xl backdrop-blur-md">
                  {Array.from({ length: 5 }).map((_, idx) => {
                    const active = idx < (hud.wantedStars ?? 0);
                    return (
                      <span
                        key={idx}
                        className={`text-sm leading-none ${
                          active
                            ? 'animate-pulse text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.85)]'
                            : 'text-slate-700'
                        }`}
                      >
                        ★
                      </span>
                    );
                  })}
                  {(hud.policeCount ?? 0) > 0 && (
                    <span className="ml-1.5 rounded bg-blue-600/80 px-1.5 py-0.5 text-[9px] font-black text-white">
                      {hud.policeCount} UNITS
                    </span>
                  )}
                </div>

                {(hud.evadeProgress ?? 0) > 0 && (
                  <div className="w-40 rounded-lg border border-cyan-500/40 bg-slate-950/85 px-2.5 py-1 backdrop-blur-md">
                    <div className="mb-0.5 flex justify-between text-[9px] font-black uppercase text-cyan-300">
                      <span>Evading</span>
                      <span>{hud.evadeProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-cyan-400 transition-all duration-100"
                        style={{ width: `${hud.evadeProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {(hud.bustProgress ?? 0) > 0 && (
                  <div className="w-40 rounded-lg border border-rose-500/60 bg-rose-950/90 px-2.5 py-1 backdrop-blur-md">
                    <div className="mb-0.5 flex justify-between text-[9px] font-black uppercase text-rose-300">
                      <span>BUSTED!</span>
                      <span>{hud.bustProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        className="h-full bg-rose-500 transition-all duration-100"
                        style={{ width: `${hud.bustProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {slug === 'car-race' && hud.radioChatter && (
              <div className="pointer-events-none absolute inset-x-0 top-24 z-20 flex justify-center">
                <div className="rounded-lg border border-blue-500/40 bg-slate-950/85 px-3.5 py-1 text-center shadow-lg backdrop-blur-md">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-blue-300">
                    {hud.radioChatter}
                  </p>
                </div>
              </div>
            )}

            {/* Hidden Debug Overlay (F3 / Backtick) */}
            {slug === 'car-race' && showDebug && hud.debugStats && (
              <div className="pointer-events-none absolute left-3 top-28 z-30 rounded-lg border border-emerald-500/40 bg-slate-950/85 px-3 py-2 font-mono text-[10px] text-emerald-300 shadow-lg backdrop-blur-md">
                <div>FPS: {hud.debugStats.fps} ({hud.debugStats.frameMs} ms)</div>
                <div>Draw Calls: {hud.debugStats.drawCalls}</div>
                <div>Active Police: {hud.debugStats.activePolice} / 10</div>
                <div>Physics Bodies: {hud.debugStats.physicsBodies}</div>
                <div>Quality: {hud.debugStats.quality.toUpperCase()}</div>
              </div>
            )}

            {/* Police Radar / Minimap (Offline Free Roam & Police Chase) */}
            {slug === 'car-race' && isOfflineFreeRoam && (
              <div className="pointer-events-none absolute bottom-40 left-3 z-20 md:bottom-6 md:left-6">
                <div className="relative h-24 w-24 overflow-hidden rounded-full border-2 border-cyan-500/40 bg-slate-950/80 shadow-xl backdrop-blur-md">
                  <div className="absolute inset-3 rounded-full border border-slate-700/60" />
                  <div className="absolute inset-x-0 top-1/2 h-px bg-slate-800/80" />
                  <div className="absolute inset-y-0 left-1/2 w-px bg-slate-800/80" />
                  {/* Player arrow at center */}
                  <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
                  {(hud.radarBlips ?? []).map((b, i) => (
                    <div
                      key={i}
                      className={`absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                        b.kind === 'police'
                          ? 'animate-pulse bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.9)]'
                          : b.kind === 'spike'
                            ? 'bg-amber-400'
                            : 'bg-slate-400/75'
                      }`}
                      style={{
                        left: `${50 + b.dx * 44}%`,
                        top: `${50 + b.dz * 44}%`
                      }}
                    />
                  ))}
                  <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[8px] font-black uppercase tracking-widest text-cyan-400/80">
                    Radar
                  </span>
                </div>
              </div>
            )}

            {/* Police Chase Tutorial Overlay */}
            {slug === 'car-race' && isPoliceChase && showChaseTutorial && (
              <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
                <div className="w-full max-w-md rounded-2xl border border-cyan-500/40 bg-slate-900 p-5 shadow-2xl">
                  <h3 className="text-lg font-black uppercase tracking-wider text-white">
                    Police Chase Briefing
                  </h3>
                  <ul className="mt-3 space-y-2 text-xs text-slate-300">
                    <li>
                      <strong className="text-amber-300">1–5 Wanted Stars:</strong>{' '}
                      More police cruisers, roadblocks, spike strips (3★+), and a tracking helicopter (4★+) deploy as your heat rises.
                    </li>
                    <li>
                      <strong className="text-cyan-300">How to Escape:</strong>{' '}
                      Break line-of-sight and stay out of radar range to fill the <em>Evading</em> bar and earn a +1,000 PT bonus.
                    </li>
                    <li>
                      <strong className="text-rose-300">Avoid Getting Busted:</strong>{' '}
                      Do not get pinned at low speed or wreck your hull!
                    </li>
                  </ul>
                  <button
                    type="button"
                    onClick={() => {
                      setShowChaseTutorial(false);
                      window.localStorage.setItem('gamehub_chase_tutorial_seen', '1');
                    }}
                    className="mt-4 w-full rounded-xl bg-cyan-500 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-cyan-400"
                  >
                    Hit the Road
                  </button>
                </div>
              </div>
            )}

            {slug === 'car-race' && hud.isBusted && (
              <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
                <div className="w-full max-w-md rounded-2xl border border-rose-500/60 bg-slate-900 p-6 text-center shadow-2xl">
                  <p className="text-xs font-black uppercase tracking-[0.25em] text-rose-400">
                    Pursuit Ended
                  </p>
                  <h2 className="mt-1 text-4xl font-black uppercase italic tracking-tight text-white">
                    BUSTED
                  </h2>
                  {hud.chaseScore && (
                    <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-left text-xs">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="font-bold text-slate-400">Final Score</span>
                        <span className="font-mono text-lg font-black text-amber-300">
                          {hud.chaseScore.totalScore.toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
                        <span>Distance ({hud.chaseScore.distanceMeters}m):</span>
                        <span className="text-right font-mono">{hud.chaseScore.distanceScore}</span>
                        <span>Near Misses ({hud.chaseScore.nearMissCount}):</span>
                        <span className="text-right font-mono">{hud.chaseScore.nearMissScore}</span>
                        <span>Drift Points:</span>
                        <span className="text-right font-mono">{hud.chaseScore.driftScore}</span>
                        <span>Police Damage:</span>
                        <span className="text-right font-mono">{hud.chaseScore.policeDamageScore}</span>
                      </div>
                    </div>
                  )}
                  {chaseLeaderboard.length > 0 && (
                    <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-left">
                      <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-cyan-400">
                        Local High Scores
                      </p>
                      <div className="space-y-1 text-[11px] text-slate-300">
                        {chaseLeaderboard.slice(0, 5).map((entry, idx) => (
                          <div key={entry.id} className="flex justify-between">
                            <span>
                              #{idx + 1} {entry.mapName} ({entry.maxStars}★)
                            </span>
                            <span className="font-mono font-bold text-white">
                              {entry.score.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="mt-5 flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        scoreSavedRef.current = false;
                        restartPursuitRef.current?.();
                      }}
                      className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:bg-rose-500"
                    >
                      Retry Pursuit
                    </button>
                    <Link
                      href="/"
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-black uppercase tracking-wider text-slate-200 transition hover:bg-slate-700"
                    >
                      Back to Hub
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {slug === 'car-race' && hud.lastViolation && (
              <div className="pointer-events-none absolute inset-x-0 top-14 z-20 flex justify-center sm:top-16">
                <div className="rounded-xl border border-rose-500/70 bg-slate-950/90 px-4 py-1.5 text-center shadow-2xl backdrop-blur-md">
                  <p className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                    Violation • {hud.lastViolation.title}
                  </p>
                </div>
              </div>
            )}

            {/* Wrecked Banner */}
            {hud.isWrecked && (
              <div className="pointer-events-none absolute inset-x-0 top-24 z-20 flex justify-center">
                <div className="rounded-xl border border-rose-500/70 bg-rose-950/90 px-5 py-2 text-center shadow-2xl backdrop-blur-md">
                  <p className="text-sm font-black uppercase tracking-widest text-rose-300">
                    Vehicle Wrecked — Respawning...
                  </p>
                </div>
              </div>
            )}

            {/* Live ABS / TCS / ESC Indicator Pills */}
            {slug === 'car-race' && (hud.absActive || hud.tcsActive || hud.escActive) && (
              <div className="pointer-events-none absolute left-1/2 top-16 z-10 flex -translate-x-1/2 items-center gap-1.5">
                {hud.absActive && (
                  <span className="rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                    ABS
                  </span>
                )}
                {hud.tcsActive && (
                  <span className="rounded bg-cyan-400/90 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                    TCS
                  </span>
                )}
                {hud.escActive && (
                  <span className="rounded bg-fuchsia-400/90 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                    ESC
                  </span>
                )}
              </div>
            )}

            {/* Driving Assists & Sensitivity Panel */}
            {slug === 'car-race' && showSettings && (
              <div className="absolute right-3 top-14 z-30 max-h-[calc(100vh-5rem)] w-72 overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-950/95 p-4 text-xs text-slate-200 shadow-2xl backdrop-blur-xl">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-black uppercase tracking-wider text-cyan-300">
                    Driving Assists
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    Close
                  </button>
                </div>

                <div className="space-y-2.5">
                  {(
                    [
                      ['abs', 'ABS (Anti-Lock Brakes)'],
                      ['tcs', 'TCS (Traction Control)'],
                      ['esc', 'ESC (Stability Control)']
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5"
                    >
                      <span className="font-semibold text-slate-200">{label}</span>
                      <input
                        type="checkbox"
                        checked={gameSettings[key]}
                        onChange={(e) =>
                          handleUpdateSettings({ [key]: e.target.checked })
                        }
                        className="h-4 w-4 accent-cyan-400"
                      />
                    </label>
                  ))}

                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        Steering Assist
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['low', 'medium', 'high'] as SteeringAssistLevel[]).map(
                        (lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() =>
                              handleUpdateSettings({ steeringAssist: lvl })
                            }
                            className={`rounded-md py-1 text-[11px] font-bold uppercase transition ${
                              gameSettings.steeringAssist === lvl
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {lvl}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        Sensitivity
                      </span>
                      <span className="font-mono font-bold text-cyan-300">
                        {gameSettings.steeringSensitivity.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.5}
                      step={0.05}
                      value={gameSettings.steeringSensitivity}
                      onChange={(e) =>
                        handleUpdateSettings({
                          steeringSensitivity: Number(e.target.value)
                        })
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        Time &amp; Weather
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(['day', 'dusk', 'night', 'rain'] as WeatherMode[]).map(
                        (w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => handleChangeWeather(w)}
                            className={`rounded-md py-1 text-[10px] font-bold uppercase transition ${
                              weather === w
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {w}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        Touch Steering
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(['wheel', 'gyro'] as TouchSteeringMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            handleUpdateSettings({ touchSteeringMode: m })
                          }
                          className={`rounded-md py-1 text-[11px] font-bold uppercase transition ${
                            gameSettings.touchSteeringMode === m
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {m === 'wheel' ? 'Wheel' : 'Gyroscope'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        Graphics Quality
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['low', 'medium', 'high'] as GraphicsQuality[]).map(
                        (q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() =>
                              handleUpdateSettings({ graphicsQuality: q })
                            }
                            className={`rounded-md py-1 text-[11px] font-bold uppercase transition ${
                              gameSettings.graphicsQuality === q
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {q}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-slate-200">
                        Mobile Orientation
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['auto', 'landscape', 'portrait'] as OrientationMode[]).map(
                        (mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              handleUpdateSettings({ orientationMode: mode });
                              const orient = screen.orientation as ScreenOrientation & {
                                lock?: (o: string) => Promise<void>;
                                unlock?: () => void;
                              };
                              if (orient) {
                                if (mode === 'auto' && typeof orient.unlock === 'function') {
                                  orient.unlock();
                                } else if (
                                  (mode === 'landscape' || mode === 'portrait') &&
                                  typeof orient.lock === 'function'
                                ) {
                                  orient.lock(mode).catch(() => {});
                                }
                              }
                            }}
                            className={`rounded-md py-1 text-[11px] font-bold uppercase transition ${
                              gameSettings.orientationMode === mode
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {mode}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="w-full rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
                  >
                    {isFullscreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowDebug((v) => !v)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
                  >
                    Debug Overlay (` / F3): {showDebug ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}
            {/* Top-Left: Angled Position + Lap + Progress Bar (or Free Roam Badge) */}
            <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex origin-top-left scale-90 flex-col gap-1.5 sm:left-5 sm:top-4 sm:scale-100">
              {isOfflineFreeRoam ? (
                <div className="flex -skew-x-12 items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-slate-950/80 px-4 py-2 shadow-xl backdrop-blur-md">
                  <div className="skew-x-12">
                    <p className="text-[9px] font-black uppercase tracking-widest text-emerald-400">
                      {isPoliceChase ? 'Police Chase • Endless' : 'Offline Mode'}
                    </p>
                    <p className="text-sm font-black uppercase tracking-wider text-white">
                      {isPoliceChase ? 'Pursuit' : 'Free Roam'} • {mapInfo.name}
                    </p>
                    {hud.chaseScore && (
                      <div className="mt-1 flex items-center gap-2 font-mono text-[11px] font-black text-amber-300">
                        <span>{hud.chaseScore.totalScore.toLocaleString()} PTS</span>
                        {hud.chaseScore.nearMissCount > 0 && (
                          <span className="rounded bg-amber-500/20 px-1 text-[9px] text-amber-200">
                            {hud.chaseScore.nearMissCount} NEAR MISS
                          </span>
                        )}
                      </div>
                    )}
                    {typeof hud.health === 'number' && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          Hull
                        </span>
                        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full transition-all duration-150 ${
                              hud.health > 50
                                ? 'bg-emerald-400'
                                : hud.health > 25
                                  ? 'bg-amber-400'
                                  : 'bg-rose-500'
                            }`}
                            style={{ width: `${Math.max(0, Math.min(100, hud.health))}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] font-bold text-slate-200">
                          {hud.health}%
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex -skew-x-12 items-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/80 px-4 py-2 shadow-xl backdrop-blur-md">
                    <div className="skew-x-12">
                      <p className="text-[9px] font-black uppercase tracking-widest text-cyan-400">
                        Pos
                      </p>
                      <p className="text-xl font-black leading-none text-white">
                        {formatOrdinal(hud.position)}
                        <span className="ml-0.5 text-xs font-bold text-slate-400">
                          /{hud.totalRacers}
                        </span>
                      </p>
                    </div>
                    <div className="h-8 w-px bg-slate-700/80" />
                    <div className="skew-x-12">
                      <p className="text-[9px] font-black uppercase tracking-widest text-amber-400">
                        Lap
                      </p>
                      <p className="text-xl font-black leading-none text-white">
                        {Math.min(hud.lap, hud.totalLaps)}
                        <span className="ml-0.5 text-xs font-bold text-slate-400">
                          /{hud.totalLaps}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="h-1.5 w-44 -skew-x-12 overflow-hidden rounded-full bg-slate-900/90 p-0.5 ring-1 ring-slate-700/70">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-fuchsia-500 transition-all duration-200"
                      style={{
                        width: `${Math.max(8, Math.min(100, (Math.min(hud.lap, hud.totalLaps) / Math.max(1, hud.totalLaps)) * 100))}%`
                      }}
                    />
                  </div>
                </>
              )}
            </div>

            {/* Top-Center (Top-Right on narrow portrait): Segmented Asphalt Nitro Bar + Drift Callout */}
            <div className="pointer-events-none absolute right-2.5 top-2.5 z-10 flex flex-col items-end gap-1.5 sm:left-1/2 sm:right-auto sm:top-4 sm:-translate-x-1/2 sm:items-center">
              <div className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-1.5 shadow-xl backdrop-blur-md">
                <Flame
                  className={`h-4 w-4 ${
                    hud.boostFuel >= 95
                      ? 'animate-pulse text-fuchsia-400'
                      : 'text-cyan-400'
                  }`}
                />
                <div className="flex gap-1">
                  {Array.from({ length: 10 }).map((_, idx) => {
                    const threshold = (idx + 1) * 10;
                    const active = hud.boostFuel >= threshold - 5;
                    const shockwave = hud.boostFuel >= 95;
                    const segColor = !active
                      ? 'bg-slate-800'
                      : shockwave
                        ? 'bg-gradient-to-t from-fuchsia-500 to-amber-300 shadow-[0_0_8px_rgba(232,121,249,0.75)]'
                        : idx < 4
                          ? 'bg-cyan-400'
                          : idx < 8
                            ? 'bg-blue-500'
                            : 'bg-fuchsia-500';
                    return (
                      <div
                        key={idx}
                        className={`h-3 w-2.5 -skew-x-12 rounded-[2px] transition-all duration-100 sm:w-3.5 ${segColor}`}
                      />
                    );
                  })}
                </div>
                <span className="ml-1 hidden font-mono text-[11px] font-black text-slate-200 sm:inline">
                  {Math.round(hud.boostFuel)}%
                </span>
              </div>

              {hud.isDrifting && (
                <div
                  className={`-skew-x-12 rounded-lg border px-3 py-0.5 text-[11px] font-black uppercase tracking-widest shadow-lg backdrop-blur-md ${
                    (hud.driftCharge ?? 0) >= 45
                      ? 'border-amber-400/70 bg-amber-500/25 text-amber-300'
                      : 'border-cyan-400/70 bg-cyan-500/20 text-cyan-300'
                  }`}
                >
                  <span className="inline-block skew-x-12">
                    {(hud.driftCharge ?? 0) >= 45 ? 'Mini-Turbo Ready!' : 'Drifting'}
                  </span>
                </div>
              )}
            </div>

            {/* Bottom-Right: Angled Digital Speedometer + RPM Arc + Gear */}
            {(() => {
              const maxKmh = Math.max(
                1,
                speedToKmh(VEHICLE_PHYSICS[slug].maxSpeed, slug)
              );
              const kmh = Math.max(0, Math.round(hud.speed));
              const gear = hud.gear ?? getGear(kmh, maxKmh);
              const rpmRatio = Math.max(0, Math.min(1, kmh / maxKmh));
              const arcLength = 157;
              const dashOffset = arcLength * (1 - rpmRatio);

              return (
                <div className="pointer-events-none absolute bottom-36 right-2.5 z-10 flex origin-bottom-right scale-90 items-center gap-3 md:bottom-5 md:right-6 md:scale-100">
                  <div className="relative flex -skew-x-12 items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/85 px-4 py-2.5 shadow-2xl backdrop-blur-md">
                    <div className="relative flex h-14 w-24 skew-x-12 flex-col items-center justify-end">
                      <svg
                        viewBox="0 0 120 68"
                        className="absolute inset-0 h-full w-full overflow-visible"
                      >
                        <path
                          d="M 10 60 A 50 50 0 0 1 110 60"
                          fill="none"
                          stroke="#1e293b"
                          strokeWidth="8"
                          strokeLinecap="round"
                        />
                        <path
                          d="M 10 60 A 50 50 0 0 1 110 60"
                          fill="none"
                          stroke="url(#rpmGrad)"
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeDasharray={arcLength}
                          strokeDashoffset={dashOffset}
                        />
                        <defs>
                          <linearGradient id="rpmGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#22d3ee" />
                            <stop offset="65%" stopColor="#3b82f6" />
                            <stop offset="100%" stopColor="#f43f5e" />
                          </linearGradient>
                        </defs>
                      </svg>
                      <span className="font-mono text-2xl font-black leading-none tracking-tight text-white">
                        {kmh}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                        km/h
                      </span>
                    </div>

                    <div className="h-10 w-px bg-slate-700/80" />

                    <div className="flex skew-x-12 flex-col items-center">
                      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                        Gear
                      </span>
                      <span className="font-mono text-2xl font-black leading-none text-cyan-400">
                        {gear}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {/* Desktop Keyboard & Orbit Hint */}
        {connectionState === 'connected' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 hidden justify-center md:flex">
            <div className="rounded-full border border-slate-800/80 bg-slate-950/70 px-4 py-1 text-[11px] font-medium text-slate-400 backdrop-blur-md">
              <span className="text-slate-200">WASD / Arrows</span> Drive •{' '}
              <span className="text-slate-200">Shift</span> Boost •{' '}
              <span className="text-cyan-300">Space / Brake+Steer</span> Drift •{' '}
              <span className="text-amber-300">C</span> Camera •{' '}
              <span className="text-slate-200">Drag</span> Orbit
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

        {iosFullscreenHint && (
          <div className="pointer-events-none absolute inset-x-4 top-16 z-40 mx-auto max-w-sm rounded-xl border border-cyan-500/40 bg-slate-950/95 px-4 py-2.5 text-center text-xs text-slate-200 shadow-2xl backdrop-blur-md">
            For fullscreen on iPhone/iPad: tap <strong>Share</strong> and select{' '}
            <strong>Add to Home Screen</strong>.
          </div>
        )}

        <TouchControls
          inputRef={touchInputRef}
          steeringMode={gameSettings.touchSteeringMode}
          onCycleCamera={handleCycleCamera}
          onToggleSteeringMode={() =>
            handleUpdateSettings({
              touchSteeringMode:
                gameSettings.touchSteeringMode === 'wheel' ? 'gyro' : 'wheel'
            })
          }
          onCalibrateGyro={() => calibrateGyroRef.current?.()}
        />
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
