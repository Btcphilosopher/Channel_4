import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { checkRateLimit } from '@/lib/security';

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`suggest:${ip}`, 180, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase();
  if (q.length < 2) {
    return NextResponse.json({ suggestions: [] });
  }
  const db = getDb();
  const like = `%${q}%`;
  const seriesHits = db
    .prepare(
      `SELECT id, slug, title, genre, format, 'programme' AS kind
       FROM series
       WHERE status = 'published' AND (LOWER(title) LIKE ? OR LOWER(genre) LIKE ? OR LOWER(tagline) LIKE ?)
       ORDER BY featured_rank ASC LIMIT 5`
    )
    .all(like, like, like);

  const episodeHits = db
    .prepare(
      `SELECT e.id, s.slug, e.title || ' (' || s.title || ')' AS title, s.genre, 'episode' AS format, 'episode' AS kind
       FROM episodes e
       JOIN series s ON s.id = e.series_id
       WHERE s.status = 'published' AND e.status = 'published' AND LOWER(e.title) LIKE ?
       LIMIT 4`
    )
    .all(like);

  return NextResponse.json({
    suggestions: [...seriesHits, ...episodeHits].slice(0, 7),
  });
}
