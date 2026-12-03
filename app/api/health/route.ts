import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '@/lib/db';

export async function GET() {
  const db = getDb();
  const seriesCount = (db.prepare('SELECT COUNT(*) AS cnt FROM series').get() as { cnt: number }).cnt;
  const livePoolReady = fs.existsSync(path.resolve(process.cwd(), '.data', 'hls', 'live-demo', 'seg_000.ts'));
  return NextResponse.json({
    ok: true,
    seriesCount,
    livePoolReady,
    timestampUtc: new Date().toISOString(),
  });
}
