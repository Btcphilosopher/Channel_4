import { getDb } from './db';
import { DEFAULT_BRAND_CONFIG, type BrandConfig } from './branding';

export interface ProgrammeSummary {
  id: string;
  slug: string;
  title: string;
  format: 'series' | 'film';
  genre: string;
  kicker: string | null;
  tagline: string;
  synopsis: string;
  content_guidance: string | null;
  guidance_age: number;
  editorial_collection: string | null;
  featured_rank: number;
  is_hero: number;
  status: string;
  published_version: number;
  required_tier: 'free' | 'plus';
  image_url: string | null;
  palette_key: string;
  alt_text: string;
  episode_count: number;
  first_episode_id: string | null;
  available_until: string | null;
  is_available: boolean;
  availability_reason: string | null;
  in_my4: boolean;
}

export interface ContinueWatchingItem {
  progress_id: string;
  episode_id: string;
  series_id: string;
  series_slug: string;
  series_title: string;
  season_number: number;
  episode_number: number;
  episode_title: string;
  resume_position_sec: number;
  duration_seconds: number;
  display_duration_minutes: number;
  progress_pct: number;
  remaining_minutes: number;
  image_url: string | null;
  palette_key: string;
  updated_at: string;
}

export function getBrandConfig(): BrandConfig {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM site_config').all() as { key: string; value: string }[];
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    brandName: map.get('brand_name') ?? DEFAULT_BRAND_CONFIG.brandName,
    shortMark: map.get('short_mark') ?? DEFAULT_BRAND_CONFIG.shortMark,
    myListLabel: map.get('my_list_label') ?? DEFAULT_BRAND_CONFIG.myListLabel,
    footerNotice: map.get('footer_notice') ?? DEFAULT_BRAND_CONFIG.footerNotice,
    liveChannelName: map.get('brand_name') ?? DEFAULT_BRAND_CONFIG.liveChannelName,
    liveDemoLabel: DEFAULT_BRAND_CONFIG.liveDemoLabel,
    defaultTerritory: DEFAULT_BRAND_CONFIG.defaultTerritory,
  };
}

function computeAvailability(row: {
  status: string;
  available_from?: string | null;
  available_until?: string | null;
  territory?: string | null;
}, requestedTerritory = 'GB'): { is_available: boolean; reason: string | null } {
  if (row.status !== 'published') {
    return { is_available: false, reason: `Programme status is ${row.status}` };
  }
  const nowMs = Date.now();
  if (row.available_from && Date.parse(row.available_from) > nowMs) {
    return { is_available: false, reason: 'Scheduled for future release' };
  }
  if (row.available_until && Date.parse(row.available_until) <= nowMs) {
    return { is_available: false, reason: 'Licence window expired' };
  }
  if (row.territory && row.territory !== requestedTerritory && row.territory !== 'ALL') {
    return { is_available: false, reason: `Restricted to ${row.territory}` };
  }
  return { is_available: true, reason: null };
}

export function listProgrammes(opts: {
  profileId: string;
  q?: string;
  genre?: string;
  format?: string;
  collection?: string;
  sort?: string;
  includeUnpublished?: boolean;
  limit?: number;
  offset?: number;
}): { items: ProgrammeSummary[]; total: number } {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (!opts.includeUnpublished) {
    where.push("s.status = 'published'");
  }
  if (opts.genre && opts.genre !== 'All') {
    if (opts.genre.toLowerCase() === 'film') {
      where.push("(LOWER(s.genre) = 'film' OR s.format = 'film')");
    } else {
      where.push('LOWER(s.genre) = LOWER(?)');
      params.push(opts.genre);
    }
  }
  if (opts.format && opts.format !== 'all') {
    where.push('LOWER(s.format) = LOWER(?)');
    params.push(opts.format);
  }
  if (opts.collection && opts.collection !== 'all') {
    where.push('LOWER(s.editorial_collection) = LOWER(?)');
    params.push(opts.collection);
  }
  if (opts.q && opts.q.trim().length > 0) {
    const like = `%${opts.q.trim().toLowerCase()}%`;
    where.push(`(
      LOWER(s.title) LIKE ? OR
      LOWER(s.tagline) LIKE ? OR
      LOWER(s.synopsis) LIKE ? OR
      LOWER(s.genre) LIKE ? OR
      EXISTS (
        SELECT 1 FROM episodes e2 WHERE e2.series_id = s.id AND (LOWER(e2.title) LIKE ? OR LOWER(e2.synopsis) LIKE ?)
      )
    )`);
    params.push(like, like, like, like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  let orderBy = 's.featured_rank ASC, s.created_at DESC';
  if (opts.sort === 'newest') orderBy = 's.updated_at DESC, s.featured_rank ASC';
  if (opts.sort === 'az') orderBy = 's.title ASC';

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM series s ${whereSql}`)
    .get(...params) as { cnt: number };

  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;

  const rows = db
    .prepare(
      `SELECT
        s.*,
        a.image_url, a.palette_key, a.alt_text,
        av.territory, av.available_from, av.available_until,
        (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id AND e.status != 'withdrawn') AS episode_count,
        (SELECT e.id FROM episodes e WHERE e.series_id = s.id AND e.status = 'published' ORDER BY e.episode_number ASC LIMIT 1) AS first_episode_id,
        CASE WHEN w.id IS NOT NULL THEN 1 ELSE 0 END AS in_my4
      FROM series s
      LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
      LEFT JOIN availability_rules av ON av.series_id = s.id
      LEFT JOIN watchlists w ON w.series_id = s.id AND w.profile_id = ?
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?`
    )
    .all(opts.profileId, ...params, limit, offset) as Array<Record<string, unknown>>;

  const items: ProgrammeSummary[] = rows.map((r) => {
    const avail = computeAvailability({
      status: String(r.status),
      available_from: r.available_from as string | null,
      available_until: r.available_until as string | null,
      territory: r.territory as string | null,
    });
    return {
      id: String(r.id),
      slug: String(r.slug),
      title: String(r.title),
      format: (r.format === 'film' ? 'film' : 'series'),
      genre: String(r.genre),
      kicker: (r.kicker as string | null) ?? null,
      tagline: String(r.tagline),
      synopsis: String(r.synopsis),
      content_guidance: (r.content_guidance as string | null) ?? null,
      guidance_age: Number(r.guidance_age ?? 0),
      editorial_collection: (r.editorial_collection as string | null) ?? null,
      featured_rank: Number(r.featured_rank ?? 99),
      is_hero: Number(r.is_hero ?? 0),
      status: String(r.status),
      published_version: Number(r.published_version ?? 1),
      required_tier: (r.required_tier === 'plus' ? 'plus' : 'free'),
      image_url: (r.image_url as string | null) ?? null,
      palette_key: String(r.palette_key ?? 'slate'),
      alt_text: String(r.alt_text ?? r.title),
      episode_count: Number(r.episode_count ?? 0),
      first_episode_id: (r.first_episode_id as string | null) ?? null,
      available_until: (r.available_until as string | null) ?? null,
      is_available: avail.is_available,
      availability_reason: avail.reason,
      in_my4: Boolean(r.in_my4),
    };
  });

  return { items, total: countRow.cnt };
}

export function getContinueWatching(profileId: string): ContinueWatchingItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        vp.id AS progress_id,
        vp.episode_id,
        vp.resume_position_sec,
        vp.updated_at,
        e.series_id,
        e.episode_number,
        e.title AS episode_title,
        e.duration_seconds,
        e.display_duration_minutes,
        COALESCE(sn.season_number, 1) AS season_number,
        s.slug AS series_slug,
        s.title AS series_title,
        a.image_url,
        a.palette_key
      FROM viewing_progress vp
      JOIN episodes e ON e.id = vp.episode_id
      JOIN series s ON s.id = e.series_id
      LEFT JOIN seasons sn ON sn.id = e.season_id
      LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
      WHERE vp.profile_id = ?
        AND vp.completed = 0
        AND vp.resume_position_sec > 0
        AND s.status = 'published'
        AND e.status = 'published'
      ORDER BY vp.updated_at DESC
      LIMIT 4`
    )
    .all(profileId) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const durSec = Math.max(1, Number(r.duration_seconds));
    const posSec = Math.min(durSec, Math.max(0, Number(r.resume_position_sec)));
    const ratio = posSec / durSec;
    const dispMins = Math.max(1, Number(r.display_duration_minutes));
    // Compute intuitive editorial remaining time aligned with display_duration_minutes
    const remainingMins = Math.max(1, Math.round(dispMins * (1 - ratio)));
    return {
      progress_id: String(r.progress_id),
      episode_id: String(r.episode_id),
      series_id: String(r.series_id),
      series_slug: String(r.series_slug),
      series_title: String(r.series_title),
      season_number: Number(r.season_number ?? 1),
      episode_number: Number(r.episode_number),
      episode_title: String(r.episode_title),
      resume_position_sec: posSec,
      duration_seconds: durSec,
      display_duration_minutes: dispMins,
      progress_pct: Math.round(ratio * 100),
      remaining_minutes: remainingMins,
      image_url: (r.image_url as string | null) ?? null,
      palette_key: String(r.palette_key ?? 'slate'),
      updated_at: String(r.updated_at),
    };
  });
}

export function getProgrammeDetail(slug: string, profileId: string) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        s.*,
        a.image_url, a.palette_key, a.alt_text,
        av.territory, av.available_from, av.available_until,
        CASE WHEN w.id IS NOT NULL THEN 1 ELSE 0 END AS in_my4
      FROM series s
      LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
      LEFT JOIN availability_rules av ON av.series_id = s.id
      LEFT JOIN watchlists w ON w.series_id = s.id AND w.profile_id = ?
      WHERE s.slug = ?`
    )
    .get(profileId, slug) as Record<string, unknown> | undefined;

  if (!row) return null;

  const avail = computeAvailability({
    status: String(row.status),
    available_from: row.available_from as string | null,
    available_until: row.available_until as string | null,
    territory: row.territory as string | null,
  });

  const seasons = db
    .prepare('SELECT * FROM seasons WHERE series_id = ? ORDER BY season_number ASC')
    .all(row.id) as Array<{ id: string; series_id: string; season_number: number; title: string }>;

  const episodesRaw = db
    .prepare(
      `SELECT e.*,
        COALESCE(sn.season_number, 1) AS season_number,
        vp.resume_position_sec,
        vp.completed
      FROM episodes e
      LEFT JOIN seasons sn ON sn.id = e.season_id
      LEFT JOIN viewing_progress vp ON vp.episode_id = e.id AND vp.profile_id = ?
      WHERE e.series_id = ?
      ORDER BY COALESCE(sn.season_number, 1) ASC, e.episode_number ASC`
    )
    .all(profileId, row.id) as Array<Record<string, unknown>>;

  const episodes = episodesRaw.map((ep) => {
    const renditions = db
      .prepare('SELECT id, label, width, height, bandwidth_bps FROM streaming_renditions WHERE episode_id = ? ORDER BY height DESC')
      .all(ep.id) as Array<{ id: string; label: string; width: number; height: number; bandwidth_bps: number }>;
    const captions = db
      .prepare('SELECT id, language, label, kind, vtt_path FROM captions WHERE episode_id = ?')
      .all(ep.id) as Array<{ id: string; language: string; label: string; kind: string; vtt_path: string }>;
    const audioTracks = db
      .prepare('SELECT id, language, label, is_audio_description, is_default FROM audio_tracks WHERE episode_id = ?')
      .all(ep.id) as Array<{ id: string; language: string; label: string; is_audio_description: number; is_default: number }>;
    return {
      id: String(ep.id),
      series_id: String(ep.series_id),
      season_id: (ep.season_id as string | null) ?? null,
      season_number: Number(ep.season_number ?? 1),
      episode_number: Number(ep.episode_number),
      title: String(ep.title),
      synopsis: String(ep.synopsis),
      duration_seconds: Number(ep.duration_seconds),
      display_duration_minutes: Number(ep.display_duration_minutes),
      status: String(ep.status),
      intro_start_sec: ep.intro_start_sec !== null ? Number(ep.intro_start_sec) : null,
      intro_end_sec: ep.intro_end_sec !== null ? Number(ep.intro_end_sec) : null,
      resume_position_sec: Number(ep.resume_position_sec ?? 0),
      completed: Boolean(ep.completed),
      renditions,
      captions,
      audioTracks,
    };
  });

  // Related programmes: transparent genre + editorial collection match
  const related = listProgrammes({
    profileId,
    genre: String(row.genre),
    limit: 5,
  }).items.filter((p) => p.slug !== slug).slice(0, 4);

  return {
    programme: {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      format: (row.format === 'film' ? 'film' : 'series') as 'series' | 'film',
      genre: String(row.genre),
      kicker: (row.kicker as string | null) ?? null,
      tagline: String(row.tagline),
      synopsis: String(row.synopsis),
      content_guidance: (row.content_guidance as string | null) ?? null,
      guidance_age: Number(row.guidance_age ?? 0),
      editorial_collection: (row.editorial_collection as string | null) ?? null,
      published_version: Number(row.published_version ?? 1),
      status: String(row.status),
      required_tier: (row.required_tier === 'plus' ? 'plus' : 'free') as 'free' | 'plus',
      image_url: (row.image_url as string | null) ?? null,
      palette_key: String(row.palette_key ?? 'slate'),
      alt_text: String(row.alt_text ?? row.title),
      available_from: (row.available_from as string | null) ?? null,
      available_until: (row.available_until as string | null) ?? null,
      territory: String(row.territory ?? 'GB'),
      is_available: avail.is_available,
      availability_reason: avail.reason,
      in_my4: Boolean(row.in_my4),
    },
    seasons,
    episodes,
    related,
  };
}

export function evaluatePlaybackAccess(opts: {
  episodeId: string;
  profileId: string;
  userTier: string;
  maturityLimit: number;
  territory?: string;
}) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        e.*,
        s.id AS series_id, s.slug AS series_slug, s.title AS series_title, s.status AS series_status,
        s.guidance_age, s.content_guidance, s.required_tier, s.genre,
        av.territory, av.available_from, av.available_until,
        COALESCE(sn.season_number, 1) AS season_number,
        a.image_url, a.palette_key
      FROM episodes e
      JOIN series s ON s.id = e.series_id
      LEFT JOIN seasons sn ON sn.id = e.season_id
      LEFT JOIN availability_rules av ON av.series_id = s.id
      LEFT JOIN artworks a ON a.series_id = s.id AND a.kind = 'hero_16x9'
      WHERE e.id = ?`
    )
    .get(opts.episodeId) as Record<string, unknown> | undefined;

  if (!row) {
    return { allowed: false as const, code: 'NOT_FOUND', reason: 'Episode does not exist.' };
  }
  if (row.series_status !== 'published') {
    return { allowed: false as const, code: 'PROGRAMME_UNPUBLISHED', reason: `Programme is currently ${String(row.series_status)}.` };
  }
  if (row.status !== 'published' || !row.hls_manifest_path) {
    return {
      allowed: false as const,
      code: 'MEDIA_UNAVAILABLE',
      reason: 'This episode is currently unavailable or awaiting media processing.',
    };
  }
  const avail = computeAvailability(
    {
      status: String(row.series_status),
      available_from: row.available_from as string | null,
      available_until: row.available_until as string | null,
      territory: row.territory as string | null,
    },
    opts.territory ?? 'GB'
  );
  if (!avail.is_available) {
    return { allowed: false as const, code: 'AVAILABILITY_BLOCKED', reason: avail.reason ?? 'Unavailable in your territory.' };
  }
  if (Number(row.guidance_age ?? 0) > opts.maturityLimit) {
    return {
      allowed: false as const,
      code: 'PROFILE_MATURITY_BLOCKED',
      reason: `Blocked by profile guidance limit (${opts.maturityLimit}+). Switch to an adult profile to watch (${String(row.guidance_age)}+).`,
    };
  }
  if (row.required_tier === 'plus' && opts.userTier !== 'plus') {
    return {
      allowed: false as const,
      code: 'ENTITLEMENT_REQUIRED',
      reason: 'Requires 4+ Ad-Free & Early Access entitlement. Upgrade in the Account Simulator.',
    };
  }

  return { allowed: true as const, episode: row };
}

export function getLiveChannelsWithSchedule() {
  const db = getDb();
  const channels = db.prepare('SELECT * FROM channels ORDER BY id ASC').all() as Array<{
    id: string;
    slug: string;
    name: string;
    is_demo_broadcast: number;
    stream_url: string;
    restart_window_minutes: number;
    tagline: string;
  }>;

  const nowMs = Date.now();
  return channels.map((ch) => {
    const slots = db
      .prepare('SELECT * FROM broadcast_schedules WHERE channel_id = ? ORDER BY starts_at_utc ASC')
      .all(ch.id) as Array<{
      id: string;
      channel_id: string;
      title: string;
      description: string;
      genre: string;
      starts_at_utc: string;
      ends_at_utc: string;
      series_slug: string | null;
    }>;

    const current = slots.find((s) => Date.parse(s.starts_at_utc) <= nowMs && Date.parse(s.ends_at_utc) > nowMs) ?? slots[0] ?? null;
    const nextIdx = current ? slots.findIndex((s) => s.id === current.id) + 1 : -1;
    const next = nextIdx >= 0 && nextIdx < slots.length ? slots[nextIdx] : null;

    return {
      ...ch,
      now: current,
      next,
      schedule: slots,
    };
  });
}
