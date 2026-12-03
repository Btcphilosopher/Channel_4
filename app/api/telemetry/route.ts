import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    eventType?: string;
    episodeId?: string;
    startupMs?: number;
    bufferingMs?: number;
    errorCode?: string;
  } | null;

  const eventType = String(body?.eventType ?? 'playback_observation').slice(0, 48);
  const db = getDb();
  // Store aggregate playback health without PII or profile viewing history
  db.prepare(
    `INSERT INTO telemetry_events (id, event_type, episode_id, startup_ms, buffering_ms, error_code, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `tel-${crypto.randomUUID().slice(0, 10)}`,
    eventType,
    body?.episodeId ? String(body.episodeId).slice(0, 64) : null,
    body?.startupMs !== undefined ? Math.max(0, Math.round(Number(body.startupMs))) : null,
    body?.bufferingMs !== undefined ? Math.max(0, Math.round(Number(body.bufferingMs))) : null,
    body?.errorCode ? String(body.errorCode).slice(0, 64) : null,
    new Date().toISOString()
  );

  return NextResponse.json({ ok: true });
}
