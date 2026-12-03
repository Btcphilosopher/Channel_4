import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, safeResolveInside } from '@/lib/security';

const CAPTIONS_ROOT = path.resolve(process.cwd(), 'public', 'media', 'captions');

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const admin = await getAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    action?: 'create' | 'reorder' | 'attach_caption';
    series_id?: string;
    episode_id?: string;
    episode_number?: number;
    title?: string;
    synopsis?: string;
    caption_label?: string;
    caption_vtt?: string;
  } | null;

  const db = getDb();
  const now = new Date().toISOString();

  if (body?.action === 'reorder' && body.episode_id && body.episode_number) {
    db.prepare('UPDATE episodes SET episode_number = ? WHERE id = ?').run(
      Math.max(1, Math.round(body.episode_number)),
      body.episode_id
    );
    db.prepare(
      `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
       VALUES (?, ?, 'REORDER_EPISODE', 'episode', ?, ?, ?)`
    ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, admin.email, body.episode_id, `Moved episode to position ${body.episode_number}.`, now);
    return NextResponse.json({ ok: true });
  }

  if (body?.action === 'attach_caption' && body.episode_id && body.caption_vtt) {
    const vttText = body.caption_vtt.trim();
    if (!vttText.startsWith('WEBVTT')) {
      return NextResponse.json({ error: 'Caption file must begin with WEBVTT header.' }, { status: 400 });
    }
    fs.mkdirSync(CAPTIONS_ROOT, { recursive: true });
    const filename = `custom-${body.episode_id.replace(/[^a-zA-Z0-9_-]/g, '')}.vtt`;
    const target = safeResolveInside(CAPTIONS_ROOT, filename);
    if (!target) return NextResponse.json({ error: 'Invalid caption path' }, { status: 400 });
    fs.writeFileSync(target, vttText, 'utf8');

    const capId = `cap-${body.episode_id}-custom`;
    db.prepare(
      `INSERT OR REPLACE INTO captions (id, episode_id, language, label, kind, vtt_path)
       VALUES (?, ?, 'en', ?, 'subtitles', ?)`
    ).run(capId, body.episode_id, body.caption_label?.trim() || 'English (Studio Updated)', `/media/captions/${filename}`);

    return NextResponse.json({ ok: true, vttPath: `/media/captions/${filename}` });
  }

  if (!body?.series_id || !body?.title) {
    return NextResponse.json({ error: 'series_id and title are required.' }, { status: 400 });
  }

  let season = db.prepare('SELECT id FROM seasons WHERE series_id = ? ORDER BY season_number ASC LIMIT 1').get(body.series_id) as
    | { id: string }
    | undefined;
  if (!season) {
    const sId = `sea-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare('INSERT INTO seasons (id, series_id, season_number, title) VALUES (?, ?, 1, ?)').run(sId, body.series_id, 'Series 1');
    season = { id: sId };
  }

  const maxEpRow = db
    .prepare('SELECT COALESCE(MAX(episode_number), 0) AS max_num FROM episodes WHERE series_id = ?')
    .get(body.series_id) as { max_num: number };
  const nextNum = body.episode_number ?? maxEpRow.max_num + 1;
  const epId = `ep-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO episodes (id, series_id, season_id, episode_number, title, synopsis, duration_seconds, display_duration_minutes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 12, 1, 'draft', ?)`
  ).run(epId, body.series_id, season.id, nextNum, body.title.trim(), body.synopsis?.trim() || 'Awaiting media upload.', now);

  db.prepare(
    `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
     VALUES (?, ?, 'CREATE_EPISODE', 'episode', ?, ?, ?)`
  ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, admin.email, epId, `Created episode ${body.title.trim()}.`, now);

  return NextResponse.json({ ok: true, id: epId, episode_number: nextNum });
}
