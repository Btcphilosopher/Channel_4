import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { getContinueWatching } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { checkMutationOrigin } from '@/lib/security';

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req);
  const db = getDb();

  const savedRows = db
    .prepare(
      `SELECT
        w.id AS watchlist_id, w.created_at AS saved_at,
        s.*,
        a.image_url, a.palette_key, a.alt_text,
        av.available_until, av.available_from, av.territory,
        (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id AND e.status != 'withdrawn') AS episode_count
      FROM watchlists w
      JOIN series s ON s.id = w.series_id
      LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
      LEFT JOIN availability_rules av ON av.series_id = s.id
      WHERE w.profile_id = ?
      ORDER BY w.created_at DESC`
    )
    .all(ctx.profile.id) as Array<Record<string, unknown>>;

  const nowMs = Date.now();
  const watchlist = savedRows.map((r) => {
    const expired = Boolean(r.available_until && Date.parse(String(r.available_until)) <= nowMs);
    const unpublished = r.status !== 'published';
    const isAvailable = !expired && !unpublished;
    return {
      watchlist_id: String(r.watchlist_id),
      saved_at: String(r.saved_at),
      id: String(r.id),
      slug: String(r.slug),
      title: String(r.title),
      format: String(r.format),
      genre: String(r.genre),
      tagline: String(r.tagline),
      required_tier: String(r.required_tier),
      episode_count: Number(r.episode_count ?? 0),
      image_url: (r.image_url as string | null) ?? null,
      palette_key: String(r.palette_key ?? 'slate'),
      alt_text: String(r.alt_text ?? r.title),
      available_until: (r.available_until as string | null) ?? null,
      is_available: isAvailable,
      availability_reason: expired
        ? 'Playback unavailable — Licence window expired'
        : unpublished
          ? `Playback unavailable — Programme ${String(r.status)}`
          : null,
    };
  });

  const history = db
    .prepare(
      `SELECT
        vp.*,
        e.title AS episode_title, e.episode_number, e.duration_seconds, e.display_duration_minutes,
        COALESCE(sn.season_number, 1) AS season_number,
        s.slug AS series_slug, s.title AS series_title,
        a.image_url, a.palette_key
      FROM viewing_progress vp
      JOIN episodes e ON e.id = vp.episode_id
      JOIN series s ON s.id = e.series_id
      LEFT JOIN seasons sn ON sn.id = e.season_id
      LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
      WHERE vp.profile_id = ?
      ORDER BY vp.updated_at DESC`
    )
    .all(ctx.profile.id);

  return NextResponse.json({
    profile: ctx.profile,
    watchlist,
    continueWatching: getContinueWatching(ctx.profile.id),
    history,
  });
}

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ctx = await getAuthContext(req);
  const body = (await req.json().catch(() => null)) as { seriesId?: string; action?: 'add' | 'remove' } | null;
  const seriesId = body?.seriesId?.trim() ?? '';
  const action = body?.action ?? 'add';

  const db = getDb();
  const exists = db.prepare('SELECT id FROM series WHERE id = ?').get(seriesId);
  if (!exists) {
    return NextResponse.json({ error: 'Programme not found' }, { status: 404 });
  }

  if (action === 'add') {
    // Idempotent insert
    db.prepare('INSERT OR IGNORE INTO watchlists (id, profile_id, series_id, created_at) VALUES (?, ?, ?, ?)').run(
      `wl-${crypto.randomUUID().slice(0, 10)}`,
      ctx.profile.id,
      seriesId,
      new Date().toISOString()
    );
    return NextResponse.json({ ok: true, inMy4: true, seriesId });
  } else {
    db.prepare('DELETE FROM watchlists WHERE profile_id = ? AND series_id = ?').run(ctx.profile.id, seriesId);
    return NextResponse.json({ ok: true, inMy4: false, seriesId });
  }
}
