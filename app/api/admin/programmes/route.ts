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
    id?: string;
    title?: string;
    slug?: string;
    format?: 'series' | 'film';
    genre?: string;
    kicker?: string;
    tagline?: string;
    synopsis?: string;
    content_guidance?: string;
    guidance_age?: number;
    editorial_collection?: string;
    featured_rank?: number;
    is_hero?: boolean;
    status?: 'draft' | 'published' | 'withdrawn';
    required_tier?: 'free' | 'plus';
    image_url?: string;
    available_until?: string | null;
    territory?: string;
    note?: string;
  } | null;

  if (!body?.title || body.title.trim().length < 2) {
    return NextResponse.json({ error: 'Programme title is required.' }, { status: 400 });
  }

  const db = getDb();
  const now = new Date().toISOString();
  const title = body.title.trim();
  const slug =
    body.slug?.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') ||
    title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  if (body.id) {
    const existing = db.prepare('SELECT * FROM series WHERE id = ?').get(body.id) as
      | { id: string; published_version: number }
      | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'Programme not found.' }, { status: 404 });
    }
    const nextVersion = existing.published_version + 1;
    const status = body.status ?? 'published';

    db.transaction(() => {
      if (body.is_hero) {
        db.prepare('UPDATE series SET is_hero = 0').run();
      }
      db.prepare(
        `UPDATE series
         SET title = ?, genre = ?, kicker = ?, tagline = ?, synopsis = ?,
             content_guidance = ?, guidance_age = ?, editorial_collection = ?,
             featured_rank = ?, is_hero = ?, status = ?, published_version = ?,
             required_tier = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        title,
        body.genre ?? 'Drama',
        body.kicker ?? null,
        body.tagline ?? '',
        body.synopsis ?? '',
        body.content_guidance ?? null,
        Number(body.guidance_age ?? 15),
        body.editorial_collection ?? null,
        Number(body.featured_rank ?? 10),
        body.is_hero ? 1 : 0,
        status,
        nextVersion,
        body.required_tier ?? 'free',
        now,
        body.id
      );

      if (body.image_url !== undefined) {
        db.prepare("UPDATE artworks SET image_url = ? WHERE series_id = ? AND kind = 'hero_16x9'").run(
          body.image_url || null,
          body.id
        );
      }

      if (body.available_until !== undefined || body.territory !== undefined) {
        db.prepare('UPDATE availability_rules SET available_until = ?, territory = ? WHERE series_id = ?').run(
          body.available_until || null,
          body.territory || 'GB',
          body.id
        );
      }

      if (status === 'published') {
        db.prepare('UPDATE programme_revisions SET is_published = 0 WHERE series_id = ?').run(body.id);
      }

      db.prepare(
        `INSERT INTO programme_revisions (id, series_id, version, snapshot_json, editor_email, note, is_published, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `rev-${crypto.randomUUID().slice(0, 8)}`,
        body.id,
        nextVersion,
        JSON.stringify({ title, genre: body.genre, status, tagline: body.tagline }),
        admin.email,
        body.note?.trim() || `Updated programme (${status})`,
        status === 'published' ? 1 : 0,
        now
      );

      db.prepare(
        `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
         VALUES (?, ?, ?, 'series', ?, ?, ?)`
      ).run(
        `aud-${crypto.randomUUID().slice(0, 8)}`,
        admin.email,
        status === 'withdrawn' ? 'WITHDRAW' : 'UPDATE_REVISION',
        body.id,
        `Updated ${title} (v${nextVersion}, status=${status}).`,
        now
      );
    })();

    return NextResponse.json({ ok: true, id: body.id, version: nextVersion });
  }

  // Create new programme
  const id = `ser-${crypto.randomUUID().slice(0, 8)}`;
  const seasonId = `sea-${crypto.randomUUID().slice(0, 8)}`;
  const status = body.status ?? 'draft';

  db.transaction(() => {
    db.prepare(
      `INSERT INTO series (id, slug, title, format, genre, kicker, tagline, synopsis, content_guidance, guidance_age, editorial_collection, featured_rank, is_hero, status, published_version, required_tier, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(
      id,
      slug,
      title,
      body.format ?? 'series',
      body.genre ?? 'Drama',
      body.kicker ?? 'NEW PROGRAMME',
      body.tagline ?? 'New independent streaming commission.',
      body.synopsis ?? 'Synopsis pending editorial review.',
      body.content_guidance ?? 'Guidance pending.',
      Number(body.guidance_age ?? 15),
      body.editorial_collection ?? 'New British Originals',
      Number(body.featured_rank ?? 20),
      body.is_hero ? 1 : 0,
      status,
      body.required_tier ?? 'free',
      now,
      now
    );

    db.prepare('INSERT INTO seasons (id, series_id, season_number, title) VALUES (?, ?, 1, ?)').run(
      seasonId,
      id,
      'Series 1'
    );
    db.prepare("INSERT INTO artworks (id, series_id, kind, image_url, palette_key, alt_text) VALUES (?, ?, 'hero_16x9', ?, 'lilac-brutalist', ?)").run(
      `art-${id}`,
      id,
      body.image_url || null,
      title
    );
    db.prepare("INSERT INTO availability_rules (id, series_id, territory, available_from, available_until) VALUES (?, ?, ?, ?, ?)").run(
      `av-${id}`,
      id,
      body.territory || 'GB',
      now,
      body.available_until || null
    );
    db.prepare(
      `INSERT INTO programme_revisions (id, series_id, version, snapshot_json, editor_email, note, is_published, created_at)
       VALUES (?, ?, 1, ?, ?, 'Created initial revision', ?, ?)`
    ).run(`rev-${id}-1`, id, JSON.stringify({ title, status }), admin.email, status === 'published' ? 1 : 0, now);
    db.prepare(
      `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
       VALUES (?, ?, 'CREATE', 'series', ?, ?, ?)`
    ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, admin.email, id, `Created programme ${title}.`, now);
  })();

  return NextResponse.json({ ok: true, id, slug });
}
