import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Global Leaderboards — Fastest Laps & Top Racers',
  description:
    'Check global rankings, win rates, and fastest lap times for Car Race and Motor Race on GameHub.',
  alternates: {
    canonical: '/leaderboards'
  }
};

export default function LeaderboardsLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return children;
}
