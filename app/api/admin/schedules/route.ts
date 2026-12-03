import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const admin = await getAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    channel_id?: string;
    title?: string;
    description?: string;
    genre?: string;
    starts_at_utc?: string;
    ends_at_utc?: string;
    series_slug?: string;
  } | null;

  if (!body?.channel_id || !body?.title || !body?.starts_at_utc || !body?.ends_at_utc) {
    return NextResponse.json({ error: 'channel_id, title, starts_at_utc, and ends_at_utc are required.' }, { status: 400 });
  }

  const startMs = Date.parse(body.starts_at_utc);
  const endMs = Date.parse(body.ends_at_utc);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return NextResponse.json({ error: 'Invalid UTC schedule window.' }, { status: 400 });
  }

  const db = getDb();
  const id = `sch-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO broadcast_schedules (id, channel_id, title, description, genre, starts_at_utc, ends_at_utc, series_slug)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    body.channel_id,
    body.title.trim(),
    body.description?.trim() || 'Scheduled broadcast slot.',
    body.genre?.trim() || 'Drama',
    new Date(startMs).toISOString(),
    new Date(endMs).toISOString(),
    body.series_slug || null
  );

  db.prepare(
    `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
     VALUES (?, ?, 'SCHEDULE_SLOT', 'broadcast_schedule', ?, ?, ?)`
  ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, admin.email, id, `Added live schedule slot "${body.title.trim()}".`, now);

  return NextResponse.json({ ok: true, id });
}
