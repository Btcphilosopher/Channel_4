import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

const LIVE_DIR = path.resolve(process.cwd(), '.data', 'hls', 'live-demo');

export async function GET(req: NextRequest, context: { params: Promise<{ channelSlug: string }> }) {
  const { channelSlug } = await context.params;
  const db = getDb();
  const channel = db
    .prepare('SELECT id, slug, restart_window_minutes FROM channels WHERE slug = ?')
    .get(channelSlug) as { id: string; slug: string; restart_window_minutes: number } | undefined;

  if (!channel) {
    return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
  }

  const segFiles = fs.existsSync(LIVE_DIR)
    ? fs
        .readdirSync(LIVE_DIR)
        .filter((f) => /^seg_\d+\.ts$/.test(f))
        .sort()
    : [];

  if (segFiles.length === 0) {
    return NextResponse.json({ error: 'Demo broadcast stream pool unavailable.' }, { status: 503 });
  }

  const restartMode = req.nextUrl.searchParams.get('restart') === '1';
  if (restartMode && channel.restart_window_minutes <= 0) {
    return NextResponse.json(
      { error: 'Restart and catch-up are disabled on this channel because no recording window is active.' },
      { status: 400 }
    );
  }

  const total = segFiles.length;
  const epochSlot = Math.floor(Date.now() / 4000);

  if (restartMode) {
    // Serve full real recording window buffer as catch-up playlist
    const lines = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:4',
      '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXT-X-PLAYLIST-TYPE:EVENT',
    ];
    for (const seg of segFiles) {
      lines.push('#EXTINF:4.000000,');
      lines.push(`/api/live/segment/${seg}`);
    }
    return new NextResponse(lines.join('\n') + '\n', {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Cache-Control': 'no-store',
      },
    });
  }

  // Sliding-window UTC-clock-aligned live playlist (5 segments = 20s live buffer)
  const windowSize = Math.min(5, total);
  const startSeq = Math.max(0, epochSlot - windowSize + 1);
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-TARGETDURATION:4',
    `#EXT-X-MEDIA-SEQUENCE:${startSeq}`,
  ];

  for (let i = 0; i < windowSize; i++) {
    const seq = startSeq + i;
    const idx = seq % total;
    if (i > 0 && idx === 0) {
      lines.push('#EXT-X-DISCONTINUITY');
    }
    lines.push('#EXTINF:4.000000,');
    lines.push(`/api/live/segment/${segFiles[idx]}`);
  }

  return new NextResponse(lines.join('\n') + '\n', {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.apple.mpegurl',
      'Cache-Control': 'no-store',
    },
  });
}
