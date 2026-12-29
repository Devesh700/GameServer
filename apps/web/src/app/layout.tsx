import type { Metadata, Viewport } from 'next';
import { PwaInstaller } from '@/components/PwaInstaller';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#05070e'
};

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || 'https://gamehub.gg';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'GameHub — Free 3D Multiplayer Car & Motorbike Racing Games Online',
    template: '%s | GameHub'
  },
  description:
    'Play free 3D multiplayer car racing, superbike motor racing, drifting, and offline free roam directly in your browser at 60 FPS. No download required—join Quick Match or Private Rooms in seconds.',
  keywords: [
    'GameHub',
    'car race game',
    'motor race game',
    '3D browser racing game',
    'multiplayer car racing online',
    'free online racing games',
    'motorbike racing game',
    'superbike game online',
    'drift racing game',
    'offline free roam car game',
    'play car game in browser',
    'no download racing game',
    'car rasing game',
    'car racing gam',
    'kar race',
    'motar race',
    'motercycle race',
    'moter bike game',
    'multiplaer',
    '3d car gam',
    'multiplayer gmae',
    'asphalt style browser game',
    'webgl 3d racing'
  ],
  authors: [{ name: 'GameHub' }],
  creator: 'GameHub',
  publisher: 'GameHub',
  manifest: '/manifest.json',
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png'
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'GameHub'
  },
  alternates: {
    canonical: '/'
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1
    }
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: '/',
    siteName: 'GameHub',
    title: 'GameHub — Free 3D Multiplayer Car & Motorbike Racing Games',
    description:
      'Instant 60 FPS 3D WebGL racing games in your browser. Race friends in Private Rooms, compete in Quick Match, or cruise in Offline Free Roam.'
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GameHub — 3D Browser Racing Arcade',
    description:
      'Play 3D Car Race & Motor Race online with real physics, drifting, nitro, and offline free roam.'
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'GameHub',
        url: siteUrl,
        description:
          'Free 3D multiplayer browser racing platform featuring Car Race and Motor Race with real-world physics, drifting, and offline free roam.',
        potentialAction: {
          '@type': 'SearchAction',
          target: `${siteUrl}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string'
        }
      },
      {
        '@type': 'ItemList',
        name: 'GameHub 3D Racing Games',
        itemListElement: [
          {
            '@type': 'VideoGame',
            position: 1,
            name: 'Car Race',
            url: `${siteUrl}/games/car-race`,
            genre: ['Racing', 'Arcade', 'Multiplayer'],
            applicationCategory: 'Game',
            operatingSystem: 'Web Browser',
            playMode: ['MultiPlayer', 'SinglePlayer'],
            description:
              '3D Asphalt-style sports car racing with realistic physics, drifting, nitro boost, multi-camera perspectives, and offline free roam.',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD'
            }
          },
          {
            '@type': 'VideoGame',
            position: 2,
            name: 'Motor Race',
            url: `${siteUrl}/games/motor-race`,
            genre: ['Racing', 'Motorcycle', 'Multiplayer'],
            applicationCategory: 'Game',
            operatingSystem: 'Web Browser',
            playMode: ['MultiPlayer', 'SinglePlayer'],
            description:
              '3D superbike motorcycle racing with dynamic knee-down lean, nitro exhaust, highway traffic, and offline free roam.',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD'
            }
          }
        ]
      }
    ]
  };

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#05070e] text-slate-100 antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
        <PwaInstaller />
      </body>
    </html>
  );
}
