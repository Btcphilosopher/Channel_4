import React from 'react';
import { notFound } from 'next/navigation';
import { getAuthContext } from '@/lib/auth';
import { getBrandConfig, getProgrammeDetail } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { ProgrammeDetailClient } from '@/components/ProgrammeDetailClient';

export const dynamic = 'force-dynamic';

export default async function ProgrammePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  const detail = getProgrammeDetail(slug, ctx.profile.id);
  if (!detail) {
    notFound();
  }

  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{ id: string; name: string; avatar_tone: string; maturity_limit: number }>;
  const brand = getBrandConfig();

  return (
    <ProgrammeDetailClient
      brand={brand}
      profile={ctx.profile}
      profiles={profiles}
      userTier={ctx.user.subscription_tier}
      programme={detail.programme}
      seasons={detail.seasons}
      episodes={detail.episodes}
      related={detail.related}
    />
  );
}
