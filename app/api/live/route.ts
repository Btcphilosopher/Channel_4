import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { getAuthContext } from '@/lib/auth';
import { getLiveChannelsWithSchedule } from '@/lib/catalogue';

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req);
  const channels = getLiveChannelsWithSchedule();
  const seg0 = path.resolve(process.cwd(), '.data', 'hls', 'live-demo', 'seg_000.ts');
  const poolHealthy = fs.existsSync(seg0);

  return NextResponse.json({
    channels: channels.map((ch) => ({
      ...ch,
      health: {
        status: poolHealthy ? 'Nominal' : 'Degraded',
        targetDurationSec: 4,
        bitrateKbps: 1800,
        liveEdgeUtc: new Date().toISOString(),
      },
    })),
    profileTimezone: ctx.profile.timezone,
    serverUtc: new Date().toISOString(),
  });
}
