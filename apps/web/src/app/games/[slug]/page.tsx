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
  Users
} from 'lucide-react';
import {
  GAME_CATALOG,
  type GameSlug,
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

  const roomRef = useRef<Room | null>(null);
  const touchInputRef = useRef<TouchInputState>({
    throttle: false,
    brake: false,
    steer: 0,
    boost: false
  });

  useEffect(() => {
    if (!game) return;

    const controller = new AbortController();
    let activeRoom: Room | null = null;

    async function join() {
      setConnectionState('connecting');
      setErrorMessage(null);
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
        setStatusMessage('Connected to room');

        room.onStateChange((state: Record<string, unknown>) => {
          const nextPhase = state.phase as RoomPhase | undefined;
          if (nextPhase) setPhase(nextPhase);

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

  const handleCanvasMount = useCallback((container: HTMLDivElement) => {
    // Phase 2 shell: Phaser 3 scenes (CarRaceScene / MotorRaceScene) mount here in Phase 3 & 4.
    const notice = document.createElement('div');
    notice.className =
      'flex h-full w-full flex-col items-center justify-center text-center p-6 text-slate-400';
    notice.innerHTML = `
      <div class="rounded-2xl border border-slate-800 bg-slate-900/80 px-6 py-5 max-w-md">
        <p class="text-sm font-semibold text-white">Game Viewport Ready</p>
        <p class="mt-1 text-xs text-slate-400">
          60 FPS Phaser 3 canvas container mounted via useRef.
        </p>
      </div>
    `;
    container.appendChild(notice);
    return () => {
      container.innerHTML = '';
    };
  }, []);

  function handleToggleReady() {
    if (!roomRef.current) return;
    const next = !isReady;
    setIsReady(next);
    roomRef.current.send('ready', { isReady: next });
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
        <GameCanvas onMount={handleCanvasMount} />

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
