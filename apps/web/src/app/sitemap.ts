import type { MetadataRoute } from 'next';
import { GAME_CATALOG } from '@gamehub/shared';

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || 'https://gamehub.gg';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const gameRoutes: MetadataRoute.Sitemap = GAME_CATALOG.map((g) => ({
    url: `${siteUrl}/games/${g.slug}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.9
  }));

  return [
    {
      url: siteUrl,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0
    },
    ...gameRoutes,
    {
      url: `${siteUrl}/leaderboards`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.8
    }
  ];
}
