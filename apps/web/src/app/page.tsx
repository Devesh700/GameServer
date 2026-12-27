'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Users,
  Flag,
  Check,
  Edit3,
  Zap,
  ShieldCheck,
  Search,
  Compass,
  Gauge,
  Sparkles,
  HelpCircle
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { GAME_CATALOG, MAP_CATALOG, type GameCatalogItem } from '@gamehub/shared';
import { Header } from '@/components/Header';
import { AuthModal } from '@/components/AuthModal';
import { GameLobbyModal } from '@/components/GameLobbyModal';
import { getCurrentUser, signOutUser } from '@/lib/supabase';
import { getSavedNickname, saveNickname } from '@/lib/player';

const SEARCH_ALIASES: Record<string, string[]> = {
  'car-race': [
    'car',
    'cars',
    'car race',
    'car rasing',
    'car rce',
    'racing',
    'racng',
    'drift',
    'drft',
    'sports car',
    'asphalt',
    'turbo',
    'auto',
    'circuit',
    'multiplayer',
    'free roam'
  ],
  'motor-race': [
    'motor',
    'moto',
    'motorbike',
    'moterbike',
    'motorcycle',
    'motercycle',
    'bike',
    'bick',
    'superbike',
    'highway',
    'nitro',
    'wheelie',
    'lean',
    'racing',
    'racng',
    'free roam'
  ]
};

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function matchesFuzzyQuery(game: GameCatalogItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = `${game.name} ${game.description} ${game.slug}`.toLowerCase();
  if (hay.includes(q)) return true;

  const aliases = SEARCH_ALIASES[game.slug] ?? [];
  if (aliases.some((alias) => alias.includes(q) || q.includes(alias))) {
    return true;
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.some((tok) =>
    aliases.some((alias) => {
      const words = alias.split(' ');
      return words.some(
        (w) => Math.abs(w.length - tok.length) <= 2 && levenshtein(w, tok) <= 2
      );
    })
  );
}

const FAQ_ITEMS = [
  {
    q: 'How do I play 3D Car Race or Motor Race online without downloading?',
    a: 'Click Race Now on any game card, choose Quick Match or create a 6-character Private Room code, and you are on the starting grid in under 15 seconds—100% in your browser at 60 FPS.'
  },
  {
    q: 'Can I play GameHub offline without a game server?',
    a: 'Yes! Select Free Roam (Offline) in the lobby or click Free Roam directly on any game card to cruise Coastal Highway, Alpine Pass, or Metro Grand Prix with AI traffic and full drift/collision physics.'
  },
  {
    q: 'How do Drift, Multi-Camera, and Camera Orbit controls work?',
    a: 'Steer while tapping Brake (S / Down / mobile Brake pedal) to initiate a drift and charge Mini-Turbo. Press C or tap the Camera button to switch between Chase, Hood/Cockpit, Bumper, and Overhead views, and drag anywhere on the screen to orbit the camera.'
  }
];

function GameCoverArt({ slug, accentColor }: { slug: string; accentColor: string }) {
  const isCar = slug === 'car-race';
  return (
    <div
      className="relative h-44 w-full overflow-hidden border-b border-white/10"
      style={{
        background: isCar
          ? 'radial-gradient(circle at 75% 25%, rgba(59,130,246,0.45), rgba(10,16,34,0.98) 70%)'
          : 'radial-gradient(circle at 75% 25%, rgba(249,115,22,0.45), rgba(15,12,28,0.98) 70%)'
      }}
    >
      {/* Glossy top highlight */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/15 to-transparent" />

      {/* Speed streaks */}
      <svg
        viewBox="0 0 400 180"
        className="h-full w-full opacity-95 transition-transform duration-500 group-hover:scale-105"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={`road-${slug}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>
        </defs>
        {/* Perspective Asphalt Ribbon */}
        <polygon
          points="0,180 155,72 255,72 400,180"
          fill={`url(#road-${slug})`}
        />
        <line
          x1="205"
          y1="72"
          x2="200"
          y2="180"
          stroke={accentColor}
          strokeWidth="3"
          strokeDasharray="10 10"
          opacity="0.7"
        />
        {/* Horizon Glow */}
        <ellipse
          cx="205"
          cy="72"
          rx="120"
          ry="18"
          fill={accentColor}
          opacity="0.28"
        />
        {/* Speed Lines */}
        <line x1="25" y1="45" x2="120" y2="62" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="2" />
        <line x1="375" y1="40" x2="280" y2="60" stroke={accentColor} strokeOpacity="0.5" strokeWidth="2.5" />
        <line x1="40" y1="125" x2="135" y2="105" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="2" />

        {isCar ? (
          /* Sleek Sports Car Silhouette */
          <g transform="translate(130, 82)">
            <ellipse cx="70" cy="54" rx="58" ry="10" fill="#000000" opacity="0.6" />
            <path
              d="M12,42 L26,22 L56,14 L96,14 L122,26 L136,38 L132,48 L12,48 Z"
              fill="#1d4ed8"
              stroke="#93c5fd"
              strokeWidth="1.8"
            />
            <path d="M44,22 L60,16 L90,16 L104,24 Z" fill="#0f172a" />
            {/* Dual glowing taillights */}
            <rect x="16" y="31" width="16" height="4" rx="2" fill="#f43f5e" />
            <rect x="108" y="31" width="16" height="4" rx="2" fill="#f43f5e" />
            {/* Nitro flames */}
            <polygon points="28,44 10,50 26,52" fill="#38bdf8" opacity="0.9" />
            <polygon points="112,44 130,50 114,52" fill="#38bdf8" opacity="0.9" />
          </g>
        ) : (
          /* Leaning Superbike Silhouette */
          <g transform="translate(148, 74) rotate(-9 50 40)">
            <ellipse cx="52" cy="64" rx="44" ry="8" fill="#000000" opacity="0.6" />
            <circle cx="24" cy="48" r="14" fill="#0f172a" stroke="#64748b" strokeWidth="3" />
            <circle cx="82" cy="48" r="14" fill="#0f172a" stroke="#64748b" strokeWidth="3" />
            <path
              d="M22,44 L44,22 L76,20 L90,34 L62,46 Z"
              fill="#ea580c"
              stroke="#fdba74"
              strokeWidth="1.8"
            />
            {/* Rider helmet */}
            <circle cx="56" cy="14" r="8" fill="#f8fafc" stroke="#f97316" strokeWidth="2" />
            {/* Nitro exhaust flare */}
            <polygon points="16,44 -8,50 14,53" fill="#22d3ee" opacity="0.95" />
          </g>
        )}
      </svg>

      {/* Top Badges */}
      <div className="absolute left-3.5 top-3.5 flex items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-white backdrop-blur-md"
          style={{
            backgroundColor: `${accentColor}40`,
            border: `1px solid ${accentColor}88`
          }}
        >
          <span
            className="h-1.5 w-1.5 animate-pulse rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          3D WebGL
        </span>
        <span className="rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-200 backdrop-blur-md">
          60 FPS
        </span>
      </div>
    </div>
  );
}

export default function HomePage() {
  const [user, setUser] = useState<User | null>(null);
  const [nickname, setNickname] = useState<string>('Racer');
  const [nicknameInput, setNicknameInput] = useState<string>('Racer');
  const [nicknameSaved, setNicknameSaved] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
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

  const filteredGames = useMemo(
    () => GAME_CATALOG.filter((g) => matchesFuzzyQuery(g, searchQuery)),
    [searchQuery]
  );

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

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a
      }
    }))
  };

  return (
    <div className="racing-grid-bg min-h-screen bg-[#05070e]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <Header
        user={user}
        nickname={nickname}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Glossy AAA Arcade Hero */}
        <section className="gloss-card relative overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-10">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-orange-500/15 blur-3xl" />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-1 text-[11px] font-black uppercase tracking-widest text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.2)]">
                <Sparkles className="h-3.5 w-3.5" />
                Next-Gen 3D Browser Racing • Zero Downloads
              </div>
              <h1 className="mt-4 text-3xl font-black uppercase italic tracking-tight text-white sm:text-5xl">
                Full Throttle.{' '}
                <span className="bg-gradient-to-r from-cyan-400 via-blue-400 to-orange-400 bg-clip-text text-transparent">
                  Instant Multiplayer.
                </span>
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Real-world aerodynamic physics, 4 dynamic camera views, drifting,
                and 3 scenic tracks. Race friends in 6-char Private Rooms or cruise
                Offline Free Roam right in your browser.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-bold text-slate-300">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 backdrop-blur-md">
                <Gauge className="h-4 w-4 text-cyan-400" />
                Real Physics
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 backdrop-blur-md">
                <Compass className="h-4 w-4 text-emerald-400" />
                Offline Free Roam
              </span>
            </div>
          </div>

          {/* Racer Tag & Search Bar */}
          <div className="relative z-10 mt-7 grid gap-3 lg:grid-cols-2">
            <form
              onSubmit={handleSaveNickname}
              className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/50 p-2.5 backdrop-blur-md"
            >
              <Edit3 className="ml-2 h-4 w-4 shrink-0 text-cyan-400" />
              <input
                type="text"
                maxLength={18}
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="Racer Tag"
                aria-label="Racer Nickname"
                className="w-full bg-transparent px-1.5 py-1.5 text-sm font-bold text-white placeholder-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-white/20"
              >
                {nicknameSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Saved
                  </>
                ) : (
                  'Save Tag'
                )}
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="hidden shrink-0 items-center gap-1 rounded-xl border border-blue-500/40 bg-blue-500/15 px-3 py-2 text-xs font-bold text-blue-300 transition hover:bg-blue-500/25 sm:inline-flex"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Save Stats
                </button>
              )}
            </form>

            {/* Misspelling-tolerant Game Search */}
            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/50 p-2.5 backdrop-blur-md">
              <Search className="ml-2 h-4 w-4 shrink-0 text-orange-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games (e.g. car race, motor bike, drift...)"
                aria-label="Search games"
                className="w-full bg-transparent px-1.5 py-1.5 text-sm font-medium text-white placeholder-slate-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="rounded-lg px-2.5 py-1 text-xs font-bold text-slate-400 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Glossy Game Catalog */}
        <section className="mt-10">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black uppercase italic tracking-wide text-white sm:text-2xl">
              Featured 3D Games
            </h2>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-bold text-slate-300">
              {filteredGames.length} {filteredGames.length === 1 ? 'Title' : 'Titles'}
            </span>
          </div>

          <div className="mt-5 grid gap-6 md:grid-cols-2">
            {filteredGames.map((game) => (
              <article
                key={game.slug}
                className="gloss-card group flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 transition duration-300 hover:-translate-y-1 hover:border-white/25"
              >
                <GameCoverArt slug={game.slug} accentColor={game.accentColor} />

                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-2xl font-black uppercase italic tracking-tight text-white">
                        {game.name}
                      </h3>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                        <Zap className="h-3 w-3" />
                        Live + Offline
                      </span>
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      {game.description}
                    </p>

                    {/* Vehicle Stat Bars */}
                    <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-2xl border border-white/5 bg-black/35 p-3">
                      {[
                        {
                          label: 'Top Speed',
                          pct: game.slug === 'motor-race' ? 94 : 86
                        },
                        {
                          label: 'Handling',
                          pct: game.slug === 'car-race' ? 92 : 84
                        },
                        {
                          label: 'Nitro',
                          pct: game.slug === 'motor-race' ? 90 : 88
                        }
                      ].map((stat) => (
                        <div key={stat.label}>
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            <span>{stat.label}</span>
                            <span className="text-slate-200">{stat.pct}</span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${stat.pct}%`,
                                backgroundColor: game.accentColor
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {MAP_CATALOG.map((m) => (
                        <span
                          key={m.id}
                          className="rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                        >
                          {m.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                    <div className="flex items-center gap-4 text-xs font-semibold text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-4 w-4 text-slate-400" />
                        {game.minPlayers}–{game.maxPlayers} Racers
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Flag className="h-4 w-4 text-slate-400" />
                        {game.laps} Laps
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/games/${game.slug}?mode=quick&map=coastal-highway&raceMode=free-roam`}
                        className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-extrabold uppercase tracking-wider text-emerald-300 transition hover:bg-emerald-500/25"
                      >
                        Free Roam
                      </Link>
                      <button
                        type="button"
                        onClick={() => setSelectedGame(game)}
                        disabled={!game.isAvailable}
                        className="gloss-btn inline-flex -skew-x-6 items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-black uppercase italic tracking-wider text-white transition hover:brightness-110 disabled:opacity-50"
                        style={{ backgroundColor: game.accentColor }}
                      >
                        <Play className="h-4 w-4 skew-x-6 fill-current" />
                        <span className="skew-x-6">Race Now</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Gamer Guide & FAQ (SEO + AI Search Discovery) */}
        <section className="mt-14 rounded-3xl border border-white/10 bg-slate-950/70 p-6 sm:p-8">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-black uppercase tracking-wide text-white">
              How GameHub Works
            </h2>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {FAQ_ITEMS.map((item) => (
              <div
                key={item.q}
                className="rounded-2xl border border-white/5 bg-white/[0.03] p-4"
              >
                <h3 className="text-sm font-bold text-white">{item.q}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {item.a}
                </p>
              </div>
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
