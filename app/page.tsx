import React from 'react';
import { getAuthContext } from '@/lib/auth';
import {
  getBrandConfig,
  getContinueWatching,
  getLiveChannelsWithSchedule,
  listProgrammes,
} from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { HomeClient } from '@/components/HomeClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const ctx = await getAuthContext();
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{ id: string; name: string; avatar_tone: string; maturity_limit: number }>;

  const brand = getBrandConfig();
  const { items: programmes } = listProgrammes({ profileId: ctx.profile.id, limit: 30 });
  const hero = programmes.find((p) => p.is_hero === 1) ?? programmes[0] ?? null;
  const continueWatching = getContinueWatching(ctx.profile.id);
  const liveChannels = getLiveChannelsWithSchedule();

  return (
    <HomeClient
      initialBrand={brand}
      initialProfile={ctx.profile}
      initialProfiles={profiles}
      initialHero={hero}
      initialContinueWatching={continueWatching}
      initialLiveChannel={liveChannels[0] ?? null}
      initialProgrammes={programmes}
    />
  );
}
