import type { Metadata } from 'next';
import { GAME_CATALOG } from '@gamehub/shared';

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const game = GAME_CATALOG.find((g) => g.slug === slug);

  if (!game) {
    return {
      title: 'Game Not Found',
      description: 'Explore free 3D multiplayer racing games on GameHub.'
    };
  }

  const isCar = game.slug === 'car-race';
  return {
    title: `${game.name} — Play Free 3D Multiplayer ${isCar ? 'Car Racing' : 'Motorbike Racing'} Online`,
    description: `${game.description} Play ${game.name} free in your browser with Quick Match, Private Rooms, or Offline Free Roam on Coastal Highway, Alpine Pass, and Metro Grand Prix.`,
    keywords: isCar
      ? [
          'Car Race',
          '3D car racing game',
          'play car race online',
          'free car game',
          'drift car game',
          'car rasing',
          'offline car free roam'
        ]
      : [
          'Motor Race',
          '3D motorcycle racing game',
          'superbike game online',
          'motorbike race',
          'moter bike game',
          'offline bike free roam'
        ],
    alternates: {
      canonical: `/games/${game.slug}`
    }
  };
}

export default function GameSlugLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return children;
}
