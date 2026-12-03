import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    adId?: string;
    episodeId?: string;
    eventType?: 'start' | 'complete' | 'skip';
  } | null;

  const db = getDb();
  db.prepare(
    `INSERT INTO ad_impressions (id, ad_id, episode_id, event_type, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(
    `ad-${crypto.randomUUID().slice(0, 10)}`,
    String(body?.adId ?? 'test-advert-01').slice(0, 48),
    body?.episodeId ? String(body.episodeId).slice(0, 64) : null,
    String(body?.eventType ?? 'start').slice(0, 24),
    new Date().toISOString()
  );

  return NextResponse.json({ ok: true });
}
