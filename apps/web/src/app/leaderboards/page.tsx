'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Trophy, ArrowLeft, AlertCircle, Loader2 } from 'lucide-react';
import { GAME_CATALOG } from '@gamehub/shared';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

interface LeaderboardRow {
  user_id: string | null;
  display_name: string;
  avatar_url: string | null;
  game_id: string;
  races_played: number;
  wins: number;
  best_finish_ms: number | null;
  best_lap_ms: number | null;
  win_rate: number | null;
}

function formatTimeMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return '—';
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export default function LeaderboardsPage() {
  const [selectedGame, setSelectedGame] = useState<string>('all');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      setRows([]);
      return;
    }

    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const rpcRes = await client!.rpc('get_leaderboard', {
          p_game_id: selectedGame === 'all' ? null : selectedGame,
          p_limit: 50
        });

        if (!rpcRes.error && Array.isArray(rpcRes.data)) {
          if (!cancelled) setRows(rpcRes.data as LeaderboardRow[]);
          return;
        }

        // Fallback to direct view query
        let query = client!
          .from('leaderboard_entries')
          .select('*')
          .order('wins', { ascending: false })
          .limit(50);

        if (selectedGame !== 'all') {
          query = query.eq('game_id', selectedGame);
        }

        const viewRes = await query;
        if (viewRes.error) {
          if (!cancelled) setError(viewRes.error.message);
        } else if (!cancelled) {
          setRows((viewRes.data ?? []) as LeaderboardRow[]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Failed to load leaderboards.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [selectedGame]);

  return (
    <div className="min-h-screen bg-[#070b14] px-4 py-10 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Arcade
          </Link>

          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setSelectedGame('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedGame === 'all'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All Games
            </button>
            {GAME_CATALOG.map((g) => (
              <button
                key={g.slug}
                type="button"
                onClick={() => setSelectedGame(g.slug)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedGame === g.slug
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Trophy className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold">Global Leaderboards</h1>
            <p className="text-sm text-slate-400">
              Top racers ranked by wins and fastest lap times.
            </p>
          </div>
        </div>

        {!isSupabaseConfigured ? (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold">Leaderboards unavailable in offline mode</p>
              <p className="mt-1 text-amber-200/80">
                Configure <code className="rounded bg-black/30 px-1">NEXT_PUBLIC_SUPABASE_URL</code>{' '}
                and <code className="rounded bg-black/30 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{' '}
                with <code className="rounded bg-black/30 px-1">supabase/migrations/001_init.sql</code>{' '}
                to enable persistent global rankings.
              </p>
            </div>
          </div>
        ) : loading ? (
          <div className="mt-8 flex items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-12 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
            Loading rankings...
          </div>
        ) : error ? (
          <div className="mt-6 rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
            {error}
          </div>
        ) : rows.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
            No completed matches recorded yet. Be the first to finish a race!
          </div>
        ) : (
          <div className="mt-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-slate-950/70 text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Racer</th>
                    <th className="px-4 py-3">Game</th>
                    <th className="px-4 py-3 text-right">Wins</th>
                    <th className="px-4 py-3 text-right">Races</th>
                    <th className="px-4 py-3 text-right">Win %</th>
                    <th className="px-4 py-3 text-right">Best Lap</th>
                    <th className="px-4 py-3 text-right">Best Finish</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {rows.map((row, idx) => (
                    <tr
                      key={`${row.user_id ?? row.display_name}-${row.game_id}-${idx}`}
                      className="hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3 font-mono font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3 font-semibold text-white">
                        {row.display_name}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300">
                        {GAME_CATALOG.find((g) => g.slug === row.game_id)?.name ??
                          row.game_id}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-400">
                        {row.wins}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-300">
                        {row.races_played}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-300">
                        {row.win_rate != null ? `${row.win_rate}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-emerald-400">
                        {formatTimeMs(row.best_lap_ms)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-blue-300">
                        {formatTimeMs(row.best_finish_ms)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
