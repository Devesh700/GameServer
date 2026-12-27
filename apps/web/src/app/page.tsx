'use client';

import { useEffect, useState } from 'react';
import {
  Play,
  Users,
  Flag,
  Sparkles,
  Check,
  Edit3,
  Zap,
  ShieldCheck
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { GAME_CATALOG, type GameCatalogItem } from '@gamehub/shared';
import { Header } from '@/components/Header';
import { AuthModal } from '@/components/AuthModal';
import { GameLobbyModal } from '@/components/GameLobbyModal';
import { getCurrentUser, signOutUser } from '@/lib/supabase';
import { getSavedNickname, saveNickname } from '@/lib/player';

export default function HomePage() {
  const [user, setUser] = useState<User | null>(null);
  const [nickname, setNickname] = useState<string>('Racer');
  const [nicknameInput, setNicknameInput] = useState<string>('Racer');
  const [nicknameSaved, setNicknameSaved] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [selectedGame, setSelectedGame] = useState<GameCatalogItem | null>(null);

  useEffect(() => {
    const saved = getSavedNickname();
    setNickname(saved);
    setNicknameInput(saved);

    getCurrentUser().then((u) => {
      if (u) setUser(u);
    });
  }, []);

  function handleSaveNickname(e: React.FormEvent) {
    e.preventDefault();
    const updated = saveNickname(nicknameInput);
    setNickname(updated);
    setNicknameInput(updated);
    setNicknameSaved(true);
    setTimeout(() => setNicknameSaved(false), 1800);
  }

  async function handleSignOut() {
    await signOutUser();
    setUser(null);
  }

  return (
    <div className="min-h-screen bg-[#070b14]">
      <Header
        user={user}
        nickname={nickname}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-br from-slate-900 via-[#0d1528] to-slate-950 p-6 sm:p-10">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-300">
              <Sparkles className="h-3.5 w-3.5" />
              Instant Browser Multiplayer • 60 FPS WebGL
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              Jump into a race in{' '}
              <span className="bg-gradient-to-r from-blue-400 to-orange-400 bg-clip-text text-transparent">
                under 15 seconds
              </span>
              .
            </h1>
            <p className="mt-3 text-base text-slate-300 sm:text-lg">
              Pick a nickname, hit Quick Match or create a 6-character Private Room,
              and race friends or AI bots on desktop and mobile.
            </p>
          </div>

          {/* Guest Nickname Bar */}
          <form
            onSubmit={handleSaveNickname}
            className="mt-7 flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Edit3 className="h-4 w-4 text-blue-400" />
              Racer Nickname
            </div>
            <div className="flex flex-1 gap-2">
              <input
                type="text"
                maxLength={18}
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="Enter your nickname"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
              >
                {nicknameSaved ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    Saved
                  </>
                ) : (
                  'Save'
                )}
              </button>
            </div>
            {!user && (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-2 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/20"
              >
                <ShieldCheck className="h-4 w-4" />
                Save Progress (Optional)
              </button>
            )}
          </form>
        </section>

        {/* Game Catalog */}
        <section className="mt-10">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              Arcade Catalog
            </h2>
            <span className="text-xs font-medium text-slate-400">
              {GAME_CATALOG.length} Live Games
            </span>
          </div>

          <div className="mt-5 grid gap-6 md:grid-cols-2">
            {GAME_CATALOG.map((game) => (
              <article
                key={game.slug}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 p-6 transition hover:border-slate-700 hover:bg-slate-900"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold text-white"
                      style={{
                        backgroundColor: `${game.accentColor}22`,
                        border: `1px solid ${game.accentColor}55`
                      }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: game.accentColor }}
                      />
                      Multiplayer Arcade
                    </span>

                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                      <Zap className="h-3.5 w-3.5" />
                      Ready
                    </span>
                  </div>

                  <h3 className="mt-4 text-2xl font-extrabold text-white">
                    {game.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    {game.description}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-slate-800/80 pt-4">
                  <div className="flex items-center gap-4 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-4 w-4 text-slate-500" />
                      {game.minPlayers}–{game.maxPlayers} Players
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Flag className="h-4 w-4 text-slate-500" />
                      {game.laps} Laps
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedGame(game)}
                    disabled={!game.isAvailable}
                    className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
                    style={{ backgroundColor: game.accentColor }}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Play Now
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={(u) => setUser(u)}
        initialNickname={nickname}
      />

      <GameLobbyModal
        game={selectedGame}
        onClose={() => setSelectedGame(null)}
      />
    </div>
  );
}
