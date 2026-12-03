import React from 'react';
import { getAuthContext } from '@/lib/auth';
import { getBrandConfig } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { Header } from '@/components/Header';
import { My4Client } from '@/components/My4Client';

export const dynamic = 'force-dynamic';

function mapWatchlistRows(savedRows: Array<Record<string, unknown>>) {
  const nowMs = Date.now();
  return savedRows.map((r) => {
    const expired = Boolean(r.available_until && Date.parse(String(r.available_until)) <= nowMs);
    const unpublished = r.status !== 'published';
    return {
      watchlist_id: String(r.watchlist_id),
      id: String(r.id),
      slug: String(r.slug),
      title: String(r.title),
      format: String(r.format),
      genre: String(r.genre),
      tagline: String(r.tagline),
      episode_count: Number(r.episode_count ?? 0),
      image_url: (r.image_url as string | null) ?? null,
      palette_key: String(r.palette_key ?? 'slate'),
      alt_text: String(r.alt_text ?? r.title),
      is_available: !expired && !unpublished,
      availability_reason: expired
        ? 'Playback unavailable — Licence window expired'
        : unpublished
          ? `Playback unavailable — Programme ${String(r.status)}`
          : null,
    };
  });
}

export default async function My4Page() {
  const ctx = await getAuthContext();
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{ id: string; name: string; avatar_tone: string; maturity_limit: number }>;
  const brand = getBrandConfig();

  const savedRows = db
    .prepare(
      `SELECT w.id AS watchlist_id, s.*, a.image_url, a.palette_key, a.alt_text,
        av.available_until,
        (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id AND e.status != 'withdrawn') AS episode_count
       FROM watchlists w
       JOIN series s ON s.id = w.series_id
       LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
       LEFT JOIN availability_rules av ON av.series_id = s.id
       WHERE w.profile_id = ?
       ORDER BY w.created_at DESC`
    )
    .all(ctx.profile.id) as Array<Record<string, unknown>>;

  const watchlist = mapWatchlistRows(savedRows);

  const history = db
    .prepare(
      `SELECT vp.*, e.title AS episode_title, e.episode_number, e.duration_seconds,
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
    .all(ctx.profile.id) as Array<{
      id: string;
      episode_id: string;
      series_slug: string;
      series_title: string;
      season_number: number;
      episode_number: number;
      episode_title: string;
      resume_position_sec: number;
      accumulated_watch_sec: number;
      duration_seconds: number;
      completed: number;
      updated_at: string;
      image_url: string | null;
      palette_key: string;
    }>;

  void Header;

  return (
    <My4Client
      brand={brand}
      initialProfile={ctx.profile}
      initialProfiles={profiles}
      initialWatchlist={watchlist}
      initialHistory={history}
    />
  );
}
