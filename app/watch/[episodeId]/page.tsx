import React from 'react';
import { getAuthContext } from '@/lib/auth';
import { getBrandConfig } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { HlsVideoPlayer } from '@/components/HlsVideoPlayer';

export const dynamic = 'force-dynamic';

export default async function WatchPage({ params }: { params: Promise<{ episodeId: string }> }) {
  const { episodeId } = await params;
  const ctx = await getAuthContext();
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{ id: string; name: string; avatar_tone: string; maturity_limit: number }>;
  const brand = getBrandConfig();

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header brand={brand} activeProfile={ctx.profile} profiles={profiles} />
      <main className="flex-1">
        <HlsVideoPlayer episodeId={episodeId} />
      </main>
      <Footer brand={brand} />
    </div>
  );
}
