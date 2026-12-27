import Link from 'next/link';
import { Trophy, ArrowLeft } from 'lucide-react';

export default function LeaderboardsPage() {
  return (
    <div className="min-h-screen bg-[#070b14] px-4 py-12 text-white sm:px-6">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Arcade
        </Link>

        <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
          <Trophy className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 text-2xl font-extrabold">Global Leaderboards</h1>
          <p className="mt-2 text-sm text-slate-400">
            Fastest lap times and match wins from Supabase will appear here once
            races are recorded.
          </p>
        </div>
      </div>
    </div>
  );
}
