'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  Zap,
  Users,
  KeyRound,
  ArrowRight,
  MapPin,
  Flag,
  Car
} from 'lucide-react';
import {
  MAP_CATALOG,
  MODE_CATALOG,
  type GameCatalogItem,
  type GameMode,
  type MapId
} from '@gamehub/shared';
import {
  VEHICLE_COLORS,
  generateRoomCode,
  getSavedVehicleColor,
  saveVehicleColor
} from '@/lib/player';

interface GameLobbyModalProps {
  game: GameCatalogItem | null;
  onClose: () => void;
}

export function GameLobbyModal({ game, onClose }: GameLobbyModalProps) {
  const router = useRouter();
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [selectedMap, setSelectedMap] = useState<MapId>('coastal-highway');
  const [selectedMode, setSelectedMode] = useState<GameMode>('circuit');
  const [selectedCar, setSelectedCar] = useState<'sports' | 'sedan' | 'suv' | 'police'>('sports');
  const [selectedWeather, setSelectedWeather] = useState<'day' | 'dusk' | 'night' | 'rain'>('night');
  const [selectedColor, setSelectedColor] = useState<string>(() =>
    getSavedVehicleColor()
  );
  const [error, setError] = useState<string | null>(null);

  if (!game) return null;

  function handleSelectColor(hex: string) {
    setSelectedColor(hex);
    saveVehicleColor(hex);
  }

  function handleQuickMatch() {
    if (!game) return;
    onClose();
    router.push(
      `/games/${game.slug}?mode=quick&map=${selectedMap}&raceMode=${selectedMode}&car=${selectedCar}&weather=${selectedWeather}`
    );
  }

  function handleCreatePrivate() {
    if (!game) return;
    const code = generateRoomCode();
    onClose();
    router.push(
      `/games/${game.slug}?mode=private&code=${code}&map=${selectedMap}&raceMode=${selectedMode}&car=${selectedCar}&weather=${selectedWeather}`
    );
  }

  function handleJoinPrivate(e: React.FormEvent) {
    e.preventDefault();
    if (!game) return;
    const normalized = roomCodeInput
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (normalized.length !== 6) {
      setError('Enter a valid 6-character room code.');
      return;
    }
    setError(null);
    onClose();
    router.push(
      `/games/${game.slug}?mode=private&code=${normalized}&map=${selectedMap}&raceMode=${selectedMode}&car=${selectedCar}&weather=${selectedWeather}`
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lobby-modal-title"
    >
      <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          aria-label="Close lobby modal"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3">
          <span
            className="h-3.5 w-3.5 rounded-full"
            style={{ backgroundColor: game.accentColor }}
          />
          <h2 id="lobby-modal-title" className="text-xl font-bold text-white">
            {game.name} — Match Lobby
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-400">
          {game.minPlayers}–{game.maxPlayers} players • Select track, mode &amp; paint
        </p>

        {/* Map Selector */}
        <div className="mt-5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <MapPin className="h-3.5 w-3.5 text-cyan-400" />
            Select Track
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {MAP_CATALOG.map((m) => {
              const active = selectedMap === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMap(m.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/10 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="text-xs font-bold">{m.name}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        m.difficulty === 'Easy'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : m.difficulty === 'Medium'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {m.difficulty}
                    </span>
                  </div>
                  <span className="mt-1 text-[11px] leading-snug text-slate-400">
                    {m.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Car Class Selector (Car Race only) */}
        {game.slug === 'car-race' && (
          <div className="mt-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Car className="h-3.5 w-3.5 text-cyan-400" />
              Vehicle Class
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'sports', name: 'Apex GT Coupe', tag: 'Fast • Agile' },
                  { id: 'sedan', name: 'Strada RS Sedan', tag: 'Balanced' },
                  { id: 'suv', name: 'Terra V8 SUV', tag: 'Heavy • Tough' },
                  { id: 'police', name: 'Interceptor', tag: 'Pursuit Spec' }
                ] as const
              ).map((c) => {
                const active = selectedCar === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCar(c.id)}
                    className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/10 text-white'
                        : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[11px] font-bold">{c.name}</span>
                    <span className="mt-0.5 text-[10px] text-slate-400">
                      {c.tag}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Time &amp; Weather
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {(['day', 'dusk', 'night', 'rain'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setSelectedWeather(w)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase transition ${
                      selectedWeather === w
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Mode Selector */}
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Flag className="h-3.5 w-3.5 text-amber-400" />
            Race Mode
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {MODE_CATALOG.filter(
              (m) => game.slug === 'car-race' || m.id !== 'police-chase'
            ).map((modeItem) => {
              const active = selectedMode === modeItem.id;
              const isOffline =
                modeItem.id === 'free-roam' || modeItem.id === 'police-chase';
              return (
                <button
                  key={modeItem.id}
                  type="button"
                  onClick={() => setSelectedMode(modeItem.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                    active
                      ? isOffline
                        ? 'border-emerald-400 bg-emerald-500/10 text-white'
                        : 'border-blue-500 bg-blue-500/10 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold">{modeItem.name}</span>
                    {isOffline ? (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                        Offline • No Server
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-blue-300">
                        {modeItem.laps} {modeItem.laps === 1 ? 'Lap' : 'Laps'}
                      </span>
                    )}
                  </div>
                  <span className="mt-1 text-[11px] leading-snug text-slate-400">
                    {modeItem.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vehicle Color Picker */}
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Vehicle Paint
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {VEHICLE_COLORS.map((c) => {
              const active = selectedColor === c.hex;
              return (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => handleSelectColor(c.hex)}
                  title={c.label}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-white bg-slate-800 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: c.hex }}
                  />
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Match / Start */}
        <div className="mt-5">
          <button
            type="button"
            onClick={handleQuickMatch}
            className="flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3.5 text-left text-white shadow-lg shadow-blue-600/20 transition hover:brightness-110"
          >
            <div className="flex items-center gap-3">
              <Zap className="h-5 w-5 text-amber-300" />
              <div>
                <p className="font-bold">
                  {selectedMode === 'free-roam'
                    ? 'Launch Free Roam (Offline)'
                    : selectedMode === 'police-chase'
                      ? 'Start Police Chase (Offline)'
                      : selectedMode === 'time-trial'
                        ? 'Start Time Trial'
                        : 'Quick Match'}
                </p>
                <p className="text-xs text-blue-100/80">
                  {selectedMode === 'free-roam'
                    ? 'Play immediately with AI traffic — no server required'
                    : selectedMode === 'police-chase'
                      ? 'Endless police pursuit & high-score challenge — no server required'
                      : selectedMode === 'time-trial'
                        ? 'Launch solo hotlap immediately'
                        : 'Auto-join an open race (bots fill empty seats)'}
                </p>
              </div>
            </div>
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>

        {/* Private Room */}
        {selectedMode !== 'time-trial' &&
          selectedMode !== 'free-roam' &&
          selectedMode !== 'police-chase' && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Users className="h-4 w-4 text-orange-400" />
                Private Room
              </div>
              <button
                type="button"
                onClick={handleCreatePrivate}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
              >
                Create 6-Char Room
              </button>
            </div>

            <form onSubmit={handleJoinPrivate} className="mt-3 flex gap-2">
              <div className="relative flex-1">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  maxLength={6}
                  value={roomCodeInput}
                  onChange={(e) => {
                    setRoomCodeInput(e.target.value.toUpperCase());
                    if (error) setError(null);
                  }}
                  placeholder="ENTER CODE (E.G. ABC123)"
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-9 pr-3 text-sm font-mono uppercase tracking-widest text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-500"
              >
                Join
              </button>
            </form>
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
