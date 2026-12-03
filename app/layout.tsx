import type { Metadata } from 'next';
import { Barlow_Condensed, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Channel 4 — Independent Streaming Concept',
  description:
    'Independent Channel 4-inspired streaming platform prototype featuring adaptive HLS playback, live demo broadcast, My4 watchlists, profiles, and studio content administration.',
  openGraph: {
    title: 'Channel 4 — Independent Streaming Concept',
    description:
      'Independent Channel 4-inspired streaming platform prototype featuring adaptive HLS playback, live demo broadcast, My4 watchlists, profiles, and studio content administration.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Channel 4 — Independent Streaming Concept',
    description:
      'Independent Channel 4-inspired streaming platform prototype featuring adaptive HLS playback, live demo broadcast, My4 watchlists, profiles, and studio content administration.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#050505] text-white selection:bg-[#c8ff00] selection:text-black" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
