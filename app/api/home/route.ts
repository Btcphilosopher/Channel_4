import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import {
  getBrandConfig,
  getContinueWatching,
  getLiveChannelsWithSchedule,
  listProgrammes,
} from '@/lib/catalogue';
import { getDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req);
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit, personalisation_enabled, captions_default, timezone FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id);

  const brand = getBrandConfig();
  const { items: allPublished } = listProgrammes({ profileId: ctx.profile.id, limit: 30 });
  const hero = allPublished.find((p) => p.is_hero === 1) ?? allPublished[0] ?? null;
  const continueWatching = getContinueWatching(ctx.profile.id);
  const liveChannels = getLiveChannelsWithSchedule();

  return NextResponse.json({
    brand,
    user: ctx.user,
    profile: ctx.profile,
    profiles,
    hero,
    continueWatching,
    liveChannel: liveChannels[0] ?? null,
    programmes: allPublished,
  });
}
