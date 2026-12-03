import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { getBrandConfig, getLiveChannelsWithSchedule } from '@/lib/catalogue';
import { getDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  const admin = await getAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  const db = getDb();
  const series = db
    .prepare(
      `SELECT s.*, a.image_url, a.palette_key, av.available_from, av.available_until, av.territory
       FROM series s
       LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
       LEFT JOIN availability_rules av ON av.series_id = s.id
       ORDER BY s.featured_rank ASC, s.updated_at DESC`
    )
    .all();

  const episodes = db
    .prepare(
      `SELECT e.*, s.title AS series_title, s.slug AS series_slug,
        COALESCE(sn.season_number, 1) AS season_number
       FROM episodes e
       JOIN series s ON s.id = e.series_id
       LEFT JOIN seasons sn ON sn.id = e.season_id
       ORDER BY s.featured_rank ASC, e.episode_number ASC`
    )
    .all();

  const revisions = db
    .prepare(
      `SELECT r.*, s.title AS series_title FROM programme_revisions r
       JOIN series s ON s.id = r.series_id
       ORDER BY r.created_at DESC LIMIT 30`
    )
    .all();

  const jobs = db
    .prepare(
      `SELECT j.*, e.title AS episode_title, s.title AS series_title,
        ms.filename, ms.width, ms.height, ms.codec_video, ms.codec_audio
       FROM media_jobs j
       JOIN episodes e ON e.id = j.episode_id
       JOIN series s ON s.id = e.series_id
       LEFT JOIN media_sources ms ON ms.id = j.source_id
       ORDER BY j.updated_at DESC LIMIT 30`
    )
    .all();

  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 40').all();
  const channels = getLiveChannelsWithSchedule();
  const brand = getBrandConfig();

  return NextResponse.json({
    admin,
    brand,
    series,
    episodes,
    revisions,
    jobs,
    channels,
    auditLogs,
  });
}
