import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.join(DATA_DIR, 'stream4.db');

const globalForDb = globalThis as unknown as {
  __stream4Db?: Database.Database;
};

export function getDb(): Database.Database {
  if (globalForDb.__stream4Db) {
    return globalForDb.__stream4Db;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initSchema(db);
  seedDatabase(db);
  globalForDb.__stream4Db = db;
  return db;
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS site_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'viewer', -- 'viewer' | 'editor' | 'admin'
      subscription_tier TEXT NOT NULL DEFAULT 'free', -- 'free' | 'plus'
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar_tone TEXT NOT NULL,
      maturity_limit INTEGER NOT NULL DEFAULT 18,
      personalisation_enabled INTEGER NOT NULL DEFAULT 1,
      captions_default INTEGER NOT NULL DEFAULT 0,
      timezone TEXT NOT NULL DEFAULT 'Europe/London',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS series (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'series', -- 'series' | 'film'
      genre TEXT NOT NULL,
      kicker TEXT,
      tagline TEXT NOT NULL,
      synopsis TEXT NOT NULL,
      content_guidance TEXT,
      guidance_age INTEGER NOT NULL DEFAULT 15,
      editorial_collection TEXT,
      featured_rank INTEGER NOT NULL DEFAULT 99,
      is_hero INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published', -- 'draft' | 'published' | 'withdrawn'
      published_version INTEGER NOT NULL DEFAULT 1,
      required_tier TEXT NOT NULL DEFAULT 'free', -- 'free' | 'plus'
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS programme_revisions (
      id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      editor_email TEXT NOT NULL,
      note TEXT NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS seasons (
      id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      season_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS episodes (
      id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      season_id TEXT,
      episode_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      synopsis TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL,
      display_duration_minutes INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'published', -- 'draft' | 'published' | 'withdrawn' | 'unavailable'
      intro_start_sec INTEGER,
      intro_end_sec INTEGER,
      clip_slug TEXT,
      hls_manifest_path TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE,
      FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS artworks (
      id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'hero_16x9',
      image_url TEXT,
      palette_key TEXT NOT NULL,
      alt_text TEXT NOT NULL,
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS availability_rules (
      id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      territory TEXT NOT NULL DEFAULT 'GB',
      available_from TEXT NOT NULL,
      available_until TEXT,
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS media_sources (
      id TEXT PRIMARY KEY,
      episode_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      width INTEGER,
      height INTEGER,
      duration_sec REAL,
      codec_video TEXT,
      codec_audio TEXT,
      uploaded_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS media_jobs (
      id TEXT PRIMARY KEY,
      episode_id TEXT NOT NULL,
      source_id TEXT,
      stage TEXT NOT NULL, -- 'upload' | 'inspect' | 'validate' | 'transcode' | 'package' | 'verify' | 'published' | 'failed' | 'cancelled'
      status TEXT NOT NULL, -- 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
      progress_pct INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 1,
      error_json TEXT,
      log_summary TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS streaming_renditions (
      id TEXT PRIMARY KEY,
      episode_id TEXT NOT NULL,
      label TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      bandwidth_bps INTEGER NOT NULL,
      playlist_path TEXT NOT NULL,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS captions (
      id TEXT PRIMARY KEY,
      episode_id TEXT NOT NULL,
      language TEXT NOT NULL,
      label TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'subtitles',
      vtt_path TEXT NOT NULL,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audio_tracks (
      id TEXT PRIMARY KEY,
      episode_id TEXT NOT NULL,
      language TEXT NOT NULL,
      label TEXT NOT NULL,
      is_audio_description INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      is_demo_broadcast INTEGER NOT NULL DEFAULT 1,
      stream_url TEXT NOT NULL,
      restart_window_minutes INTEGER NOT NULL DEFAULT 0,
      tagline TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS broadcast_schedules (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      genre TEXT NOT NULL,
      starts_at_utc TEXT NOT NULL,
      ends_at_utc TEXT NOT NULL,
      series_slug TEXT,
      FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS watchlists (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(profile_id, series_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playback_sessions (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      last_sequence_no INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS viewing_progress (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      resume_position_sec INTEGER NOT NULL DEFAULT 0,
      accumulated_watch_sec INTEGER NOT NULL DEFAULT 0,
      last_sequence_no INTEGER NOT NULL DEFAULT 0,
      last_session_id TEXT,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(profile_id, episode_id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS telemetry_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      episode_id TEXT,
      startup_ms INTEGER,
      buffering_ms INTEGER,
      error_code TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ad_impressions (
      id TEXT PRIMARY KEY,
      ad_id TEXT NOT NULL,
      episode_id TEXT,
      event_type TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_events (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      plan_tier TEXT NOT NULL,
      amount_pence INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function seedDatabase(db: Database.Database): void {
  const existingSeries = db.prepare('SELECT COUNT(*) AS cnt FROM series').get() as { cnt: number };
  if (existingSeries.cnt > 0) {
    return;
  }

  const now = new Date();
  const isoNow = now.toISOString();
  const pastYear = new Date(now.getTime() - 180 * 86400_000).toISOString();
  const nextYear = new Date(now.getTime() + 365 * 86400_000).toISOString();
  const expiredDate = new Date(now.getTime() - 14 * 86400_000).toISOString();

  // Configurable branding
  db.prepare(`INSERT OR IGNORE INTO site_config (key, value, updated_at) VALUES (?, ?, ?)`)
    .run('brand_name', 'Channel 4', isoNow);
  db.prepare(`INSERT OR IGNORE INTO site_config (key, value, updated_at) VALUES (?, ?, ?)`)
    .run('short_mark', '4', isoNow);
  db.prepare(`INSERT OR IGNORE INTO site_config (key, value, updated_at) VALUES (?, ?, ?)`)
    .run('my_list_label', 'My4', isoNow);
  db.prepare(`INSERT OR IGNORE INTO site_config (key, value, updated_at) VALUES (?, ?, ?)`)
    .run('footer_notice', 'Independent design concept · Illustrative programmes', isoNow);

  // Demo Household Viewer User (password: demo4viewer - only for explicit demo sign-in; Admin is claimed separately via first-run form or ADMIN_PASSCODE)
  // Note: Scrypt hash generated deterministically for the demo viewer account.
  db.prepare(`INSERT INTO users (id, email, name, password_hash, role, subscription_tier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run('user-demo-1', 'viewer@fourstream.demo', 'London Household', 'demo_household_no_admin', 'viewer', 'free', isoNow);

  // Profiles
  const insertProfile = db.prepare(`
    INSERT INTO profiles (id, user_id, name, avatar_tone, maturity_limit, personalisation_enabled, captions_default, timezone, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertProfile.run('profile-alex', 'user-demo-1', 'Alex', '#c8ff00', 18, 1, 0, 'Europe/London', isoNow);
  insertProfile.run('profile-sam', 'user-demo-1', 'Sam', '#c59af2', 18, 1, 1, 'Europe/London', isoNow);
  insertProfile.run('profile-maya', 'user-demo-1', 'Maya', '#38bdf8', 12, 0, 1, 'Europe/London', isoNow);

  // 14 Fictional Programmes
  const insertSeries = db.prepare(`
    INSERT INTO series (id, slug, title, format, genre, kicker, tagline, synopsis, content_guidance, guidance_age, editorial_collection, featured_rank, is_hero, status, published_version, required_tier, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRevision = db.prepare(`
    INSERT INTO programme_revisions (id, series_id, version, snapshot_json, editor_email, note, is_published, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertArtwork = db.prepare(`
    INSERT INTO artworks (id, series_id, kind, image_url, palette_key, alt_text)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertAvail = db.prepare(`
    INSERT INTO availability_rules (id, series_id, territory, available_from, available_until)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertSeason = db.prepare(`
    INSERT INTO seasons (id, series_id, season_number, title) VALUES (?, ?, ?, ?)
  `);
  const insertEp = db.prepare(`
    INSERT INTO episodes (id, series_id, season_id, episode_number, title, synopsis, duration_seconds, display_duration_minutes, status, intro_start_sec, intro_end_sec, clip_slug, hls_manifest_path, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRendition = db.prepare(`
    INSERT INTO streaming_renditions (id, episode_id, label, width, height, bandwidth_bps, playlist_path)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertCaption = db.prepare(`
    INSERT INTO captions (id, episode_id, language, label, kind, vtt_path)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertAudio = db.prepare(`
    INSERT INTO audio_tracks (id, episode_id, language, label, is_audio_description, is_default)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const programmes = [
    {
      id: 'ser-out-of-hours',
      slug: 'out-of-hours',
      title: 'Out of Hours',
      format: 'series',
      genre: 'Drama',
      kicker: 'NEW ORIGINAL DRAMA',
      tagline: 'When the city sleeps, their stories begin.',
      synopsis:
        'Three longtime friends working late shifts across East London cross paths every night outside a Bethnal Green café, untangling debts, ambition, and loyalty before the first Overground train arrives.',
      content_guidance: 'Strong language and adult themes.',
      guidance_age: 15,
      editorial_collection: 'New British Originals',
      featured_rank: 1,
      is_hero: 1,
      status: 'published',
      required_tier: 'free',
      image_url: '/media/artwork/out-of-hours.jpg',
      palette_key: 'red-neon-london',
      alt_text: 'Three adult friends laughing over coffee outside a red neon-lit East London cafe at night',
      available_until: nextYear,
    },
    {
      id: 'ser-night-shift',
      slug: 'night-shift',
      title: 'Night Shift',
      format: 'series',
      genre: 'Drama',
      kicker: 'RETURNING DRAMA',
      tagline: 'Fourteen hours between dusk and handover.',
      synopsis:
        'Inside a busy North London acute admissions unit, junior registrar Dr. Clara Shaw and her ward team navigate impossible triage calls across six relentless winter nights.',
      content_guidance: 'Medical scenes and moderate language.',
      guidance_age: 15,
      editorial_collection: 'Critically Followed',
      featured_rank: 2,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: '/media/artwork/night-shift.jpg',
      palette_key: 'hospital-slate',
      alt_text: 'Female NHS doctor in navy scrubs standing in a quiet hospital corridor at night',
      available_until: nextYear,
    },
    {
      id: 'ser-big-question',
      slug: 'the-big-question',
      title: 'The Big Question',
      format: 'series',
      genre: 'Documentaries',
      kicker: 'WEEKLY DEBATE',
      tagline: 'One studio. Unfiltered public reckoning.',
      synopsis:
        'Economists, local campaigners, and policymakers face live audience cross-examination on housing, energy, and Britain’s changing cities.',
      content_guidance: 'Live debate themes.',
      guidance_age: 12,
      editorial_collection: 'Current Affairs',
      featured_rank: 3,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: '/media/artwork/big-question.jpg',
      palette_key: 'studio-magenta',
      alt_text: 'Current affairs presenter speaking on a geometric magenta and purple studio set',
      available_until: nextYear,
    },
    {
      id: 'ser-room-for-one-more',
      slug: 'room-for-one-more',
      title: 'Room for One More',
      format: 'series',
      genre: 'Comedy',
      kicker: 'FLATSHARE COMEDY',
      tagline: 'Four keys, three mugs, zero boundaries.',
      synopsis:
        'When a sublet mixes up two tenants in a crooked Hackney terrace, three mismatched housemates turn awkward rent maths into chaotic found family.',
      content_guidance: 'Mild language.',
      guidance_age: 12,
      editorial_collection: 'Comedy Nights',
      featured_rank: 4,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: '/media/artwork/room-for-one-more.jpg',
      palette_key: 'kitchen-daylight',
      alt_text: 'Three housemates laughing over tea mugs in a sunlit East London kitchen',
      available_until: nextYear,
    },
    {
      id: 'ser-wild-coast',
      slug: 'wild-coast',
      title: 'Wild Coast',
      format: 'series',
      genre: 'Documentaries',
      kicker: 'NATURAL HISTORY',
      tagline: 'Where the Atlantic tests the edge of Britain.',
      synopsis:
        'Filmed across four stormy seasons from Lizard Point to the Outer Hebrides, following lifeboat crews, marine biologists, and seabird colonies.',
      content_guidance: 'Suitable for all ages.',
      guidance_age: 0,
      editorial_collection: 'Britain in Focus',
      featured_rank: 5,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: '/media/artwork/wild-coast.jpg',
      palette_key: 'atlantic-slate',
      alt_text: 'Atlantic ocean waves crashing against dark Cornish sea cliffs',
      available_until: nextYear,
    },
    {
      id: 'ser-south-circular',
      slug: 'south-circular',
      title: 'South Circular',
      format: 'series',
      genre: 'Drama',
      kicker: 'THRILLER',
      tagline: 'Every junction remembers who passed through.',
      synopsis:
        'A sound archivist in Camberwell uncovers a pattern of missing courier vans along the A205 and follows the audio trail across South London.',
      content_guidance: 'Threat and strong language.',
      guidance_age: 15,
      editorial_collection: 'New British Originals',
      featured_rank: 6,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: '/media/artwork/south-circular.jpg',
      palette_key: 'amber-overpass',
      alt_text: 'Low-angle portrait of a young Black woman against an amber evening London sky',
      available_until: nextYear,
    },
    {
      id: 'ser-the-flats',
      slug: 'the-flats',
      title: 'The Flats',
      format: 'series',
      genre: 'Drama',
      kicker: 'SOCIAL DRAMA',
      tagline: 'Sixteen storeys of shared walls and quiet defiance.',
      synopsis:
        'Residents of a post-war modernist estate in Sheffield fight a sudden redevelopment notice while uncovering sixty years of neighbourhood history.',
      content_guidance: 'Mild language and emotional themes.',
      guidance_age: 12,
      editorial_collection: 'New British Originals',
      featured_rank: 7,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: null,
      palette_key: 'lilac-brutalist',
      alt_text: 'Brutalist residential tower block set against a pale lilac sky',
      available_until: nextYear,
    },
    {
      id: 'ser-hacked-britain',
      slug: 'hacked-britain',
      title: 'Hacked Britain',
      format: 'series',
      genre: 'Documentaries',
      kicker: 'INVESTIGATION',
      tagline: 'Inside the ransomware crews targeting public infrastructure.',
      synopsis:
        'Forensic investigators, NHS IT responders, and whistleblowers reconstruct how municipal networks defend against automated cyber extortion.',
      content_guidance: 'Contains accounts of cybercrime.',
      guidance_age: 12,
      editorial_collection: 'Current Affairs',
      featured_rank: 8,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: null,
      palette_key: 'emerald-shadow',
      alt_text: 'Hooded silhouette illuminated by cool emerald terminal glow',
      available_until: nextYear,
    },
    {
      id: 'ser-the-interview',
      slug: 'the-interview',
      title: 'The Interview',
      format: 'film',
      genre: 'Drama',
      kicker: 'ORIGINAL FILM',
      tagline: 'Forty-five minutes on tape. Only one version leaves the room.',
      synopsis:
        'A veteran Whitehall press secretary grants one unscripted exit interview to an investigative podcaster on the night a leaked dossier goes public.',
      content_guidance: 'Strong language.',
      guidance_age: 15,
      editorial_collection: 'Film4 Showcase',
      featured_rank: 9,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: null,
      palette_key: 'crimson-studio',
      alt_text: 'Side profile editorial portrait against deep crimson backdrop',
      available_until: nextYear,
    },
    {
      id: 'ser-canal-boat',
      slug: 'canal-boat-chronicles',
      title: 'Canal Boat Chronicles',
      format: 'series',
      genre: 'Reality',
      kicker: 'OBSERVATIONAL',
      tagline: 'Four miles an hour from Regent’s Canal to Birmingham.',
      synopsis:
        'First-time narrowboat liveaboards learn lock mechanics, winter stove upkeep, and moorings etiquette across Britain’s historic waterways.',
      content_guidance: 'Suitable for all ages.',
      guidance_age: 0,
      editorial_collection: 'Britain in Focus',
      featured_rank: 10,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: null,
      palette_key: 'teal-waterway',
      alt_text: 'Minimalist narrowboat silhouette over calm teal canal stripes',
      available_until: nextYear,
    },
    {
      id: 'ser-east-end-bakers',
      slug: 'east-end-bakers',
      title: 'East End Bakers',
      format: 'series',
      genre: 'Reality',
      kicker: 'COMPETITION',
      tagline: '5 AM ovens, heritage grains, and local pride.',
      synopsis:
        'Twelve independent neighbourhood bakers across Tower Hamlets and Newham compete to supply London’s oldest weekend street market.',
      content_guidance: 'Suitable for all ages.',
      guidance_age: 0,
      editorial_collection: 'Weekend Warmers',
      featured_rank: 11,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: null,
      palette_key: 'ochre-oven',
      alt_text: 'Warm golden bakery graphic motif',
      available_until: nextYear,
    },
    {
      id: 'ser-last-bus',
      slug: 'last-bus-from-peckham',
      title: 'Last Bus from Peckham',
      format: 'film',
      genre: 'Comedy',
      kicker: 'COMEDY FEATURE',
      tagline: 'Wrong route. Right night.',
      synopsis:
        'Two wedding DJs miss the final rail replacement coach and hitch a chaotic cross-town ride with an eccentric night-bus inspector.',
      content_guidance: 'Moderate language and comic peril.',
      guidance_age: 12,
      editorial_collection: 'Comedy Nights',
      featured_rank: 12,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: null,
      palette_key: 'cobalt-nightbus',
      alt_text: 'Night bus route graphic in cobalt blue and acid green',
      available_until: nextYear,
    },
    {
      id: 'ser-concrete-clover',
      slug: 'concrete-and-clover',
      title: 'Concrete & Clover',
      format: 'film',
      genre: 'Film',
      kicker: 'ARCHIVE FEATURE',
      tagline: 'An urban allotment saga from Milton Keynes.',
      synopsis:
        'A beloved community garden faces a ring-road expansion in this bittersweet British indie feature. (Seeded with an expired licence window to demonstrate My4 preservation.)',
      content_guidance: 'Mild language.',
      guidance_age: 12,
      editorial_collection: 'Film4 Showcase',
      featured_rank: 13,
      is_hero: 0,
      status: 'published',
      required_tier: 'free',
      image_url: null,
      palette_key: 'moss-concrete',
      alt_text: 'Architectural concrete and clover botanical geometry',
      available_until: expiredDate, // EXPIRED!
    },
    {
      id: 'ser-midnight-ferry',
      slug: 'midnight-ferry',
      title: 'Midnight Ferry',
      format: 'series',
      genre: 'Drama',
      kicker: '4+ EARLY ACCESS',
      tagline: 'North Sea crossings where every passenger has an alias.',
      synopsis:
        'An early-access maritime mystery aboard the overnight Hull-to-Rotterdam ferry. Requires 4+ Ad-Free subscription entitlement in the local simulator.',
      content_guidance: 'Strong language and suspense.',
      guidance_age: 15,
      editorial_collection: '4+ Exclusives',
      featured_rank: 14,
      is_hero: 0,
      status: 'published',
      required_tier: 'plus',
      image_url: null,
      palette_key: 'indigo-northsea',
      alt_text: 'Deep indigo North Sea horizon editorial card',
      available_until: nextYear,
    },
  ];

  for (const p of programmes) {
    insertSeries.run(
      p.id,
      p.slug,
      p.title,
      p.format,
      p.genre,
      p.kicker,
      p.tagline,
      p.synopsis,
      p.content_guidance,
      p.guidance_age,
      p.editorial_collection,
      p.featured_rank,
      p.is_hero,
      p.status,
      1,
      p.required_tier,
      isoNow,
      isoNow
    );
    insertRevision.run(
      `rev-${p.id}-v1`,
      p.id,
      1,
      JSON.stringify({ title: p.title, synopsis: p.synopsis, genre: p.genre, status: p.status }),
      'editorial-desk@fourstream.demo',
      'Initial published catalogue revision',
      1,
      isoNow
    );
    insertArtwork.run(`art-${p.id}`, p.id, 'hero_16x9', p.image_url, p.palette_key, p.alt_text);
    insertAvail.run(`avail-${p.id}`, p.id, 'GB', pastYear, p.available_until);
  }

  // Seasons & Episodes
  // 1. Out of Hours (Season 1, 6 episodes — E1 & E2 playable real HLS)
  insertSeason.run('sea-ooh-1', 'ser-out-of-hours', 1, 'Series 1');
  insertEp.run(
    'ep-ooh-s1e1', 'ser-out-of-hours', 'sea-ooh-1', 1,
    'Closing Time',
    'Tariq faces an unexpected lease renewal while Naomi returns to Bethnal Green after three years away.',
    24, 46, 'published', 2, 8, 'out-of-hours-s1e1', '/media/hls/out-of-hours-s1e1/master.m3u8', isoNow
  );
  insertEp.run(
    'ep-ooh-s1e2', 'ser-out-of-hours', 'sea-ooh-1', 2,
    'First Train Home',
    'A missing invoice forces the trio across Dalston before dawn while the night market sets up.',
    20, 44, 'published', 2, 7, 'out-of-hours-s1e2', '/media/hls/out-of-hours-s1e2/master.m3u8', isoNow
  );
  for (const [n, t] of [
    [3, 'Red Neon'],
    [4, 'Spare Key'],
    [5, 'East London Line'],
    [6, 'Daybreak'],
  ] as const) {
    insertEp.run(
      `ep-ooh-s1e${n}`, 'ser-out-of-hours', 'sea-ooh-1', n, t,
      `Episode ${n} of Out of Hours continues the overnight story across East London.`,
      24, 45, 'published', 2, 8, 'out-of-hours-s1e1', '/media/hls/out-of-hours-s1e1/master.m3u8', isoNow
    );
  }

  // 2. Night Shift (Season 1, E1-E4)
  insertSeason.run('sea-ns-1', 'ser-night-shift', 1, 'Series 1');
  for (let n = 1; n <= 4; n++) {
    insertEp.run(
      `ep-ns-s1e${n}`, 'ser-night-shift', 'sea-ns-1', n,
      n === 4 ? 'Ward Seven' : `Night ${n}`,
      'A winter storm fills acute admissions as Dr. Clara Shaw covers an understaffed overnight ward.',
      24, 48, 'published', null, null, 'night-shift-s1e4', '/media/hls/night-shift-s1e4/master.m3u8', isoNow
    );
  }

  // 3. The Big Question (Season 3, E6)
  insertSeason.run('sea-bq-3', 'ser-big-question', 3, 'Series 3');
  insertEp.run(
    'ep-bq-s3e6', 'ser-big-question', 'sea-bq-3', 6,
    'Who Owns the High Street?',
    'Business owners, council planners, and housing advocates debate high-street regeneration live.',
    24, 52, 'published', null, null, 'out-of-hours-s1e1', '/media/hls/out-of-hours-s1e1/master.m3u8', isoNow
  );

  // 4. Room for One More (Season 2, E2)
  insertSeason.run('sea-rfom-2', 'ser-room-for-one-more', 2, 'Series 2');
  insertEp.run(
    'ep-rfom-s2e2', 'ser-room-for-one-more', 'sea-rfom-2', 2,
    'The Landlord Inspection',
    'Twenty minutes to hide an extra sofa, three bikes, and a borrowed whippet.',
    20, 26, 'published', null, null, 'out-of-hours-s1e2', '/media/hls/out-of-hours-s1e2/master.m3u8', isoNow
  );

  // 5. Wild Coast (Season 1, E1)
  insertSeason.run('sea-wc-1', 'ser-wild-coast', 1, 'Series 1');
  insertEp.run(
    'ep-wc-s1e1', 'ser-wild-coast', 'sea-wc-1', 1,
    'Atlantic Edge',
    'Winter swells batter Land’s End as marine researchers track grey seal pups along hidden coves.',
    24, 56, 'published', null, null, 'night-shift-s1e4', '/media/hls/night-shift-s1e4/master.m3u8', isoNow
  );

  // 6. South Circular (Season 1, E1 & E2)
  insertSeason.run('sea-sc-1', 'ser-south-circular', 1, 'Series 1');
  insertEp.run(
    'ep-sc-s1e1', 'ser-south-circular', 'sea-sc-1', 1,
    'Overpass',
    'Maya picks up an encrypted frequency spike near the Camberwell flyover.',
    20, 47, 'published', null, null, 'south-circular-s1e1', '/media/hls/south-circular-s1e1/master.m3u8', isoNow
  );
  insertEp.run(
    'ep-sc-s1e2', 'ser-south-circular', 'sea-sc-1', 2,
    'Signal Loss',
    'Following the courier route east toward Woolwich reveals a shell depot.',
    20, 46, 'published', null, null, 'south-circular-s1e1', '/media/hls/south-circular-s1e1/master.m3u8', isoNow
  );

  // 7. The Flats (S1 E1 available + S1 E2 unavailable/failed transcode for demo)
  insertSeason.run('sea-flats-1', 'ser-the-flats', 1, 'Series 1');
  insertEp.run(
    'ep-flats-s1e1', 'ser-the-flats', 'sea-flats-1', 1,
    'Top Landing',
    'Notice letters arrive on every doormat from floor one to sixteen.',
    20, 45, 'published', null, null, 'south-circular-s1e1', '/media/hls/south-circular-s1e1/master.m3u8', isoNow
  );
  insertEp.run(
    'ep-flats-s1e2', 'ser-the-flats', 'sea-flats-1', 2,
    'The Boiler Room (Media Pending)',
    'Currently unavailable pending audio codec re-ingest in Studio Admin.',
    20, 44, 'unavailable', null, null, null, null, isoNow
  );

  // Remaining programmes (single or multi episodes)
  const extraEps = [
    ['ep-hb-s1e1', 'ser-hacked-britain', 'sea-hb-1', 1, 'Zero Day in the Town Hall', 'How a single phishing click froze municipal services.', 24, 50, 'published', 'night-shift-s1e4'],
    ['ep-int-film', 'ser-the-interview', null, 1, 'The Interview (Feature Film)', 'Forty-five tense minutes on tape inside Whitehall.', 20, 94, 'published', 'south-circular-s1e1'],
    ['ep-cb-s1e1', 'ser-canal-boat', 'sea-cb-1', 1, 'Lock Fourteen', 'Learning to steer forty feet of steel past Camden Market.', 20, 42, 'published', 'out-of-hours-s1e2'],
    ['ep-eeb-s1e1', 'ser-east-end-bakers', 'sea-eeb-1', 1, 'Sourdough Dawn', 'Twelve bakers prove their starters before 6 AM.', 20, 48, 'published', 'out-of-hours-s1e2'],
    ['ep-lb-film', 'ser-last-bus', null, 1, 'Last Bus from Peckham', 'A chaotic midnight comedy across South East London.', 20, 88, 'published', 'out-of-hours-s1e2'],
    ['ep-cc-film', 'ser-concrete-clover', null, 1, 'Concrete & Clover', 'Archive feature film (licence expired).', 20, 92, 'published', 'south-circular-s1e1'],
    ['ep-mf-s1e1', 'ser-midnight-ferry', 'sea-mf-1', 1, 'Deck Four', 'Early-access maritime drama for 4+ members.', 24, 50, 'published', 'out-of-hours-s1e1'],
  ] as const;

  for (const [epId, serId, seaId, num, title, syn, dur, dispMin, st, clipSlug] of extraEps) {
    if (seaId) {
      insertSeason.run(seaId, serId, 1, 'Series 1');
    }
    insertEp.run(
      epId, serId, seaId, num, title, syn, dur, dispMin, st, null, null,
      clipSlug, `/media/hls/${clipSlug}/master.m3u8`, isoNow
    );
  }

  // Real renditions, captions, audio tracks for every episode that has a clip_slug
  const epsWithClips = db.prepare('SELECT id, clip_slug FROM episodes WHERE clip_slug IS NOT NULL').all() as {
    id: string;
    clip_slug: string;
  }[];

  for (const ep of epsWithClips) {
    insertRendition.run(
      `ren-${ep.id}-720`, ep.id, '720p HD', 1280, 720, 1950000,
      `/media/hls/${ep.clip_slug}/v720/index.m3u8`
    );
    insertRendition.run(
      `ren-${ep.id}-360`, ep.id, '360p SD', 640, 360, 780000,
      `/media/hls/${ep.clip_slug}/v360/index.m3u8`
    );
    insertCaption.run(
      `cap-${ep.id}-en`, ep.id, 'en', 'English [CC]', 'subtitles', `/media/captions/${ep.clip_slug}.vtt`
    );
    insertAudio.run(`aud-${ep.id}-en`, ep.id, 'en', 'English Stereo', 0, 1);
    if (ep.clip_slug === 'out-of-hours-s1e1' || ep.clip_slug === 'night-shift-s1e4') {
      insertAudio.run(`aud-${ep.id}-ad`, ep.id, 'en-GB', 'English Audio Description', 1, 0);
    }
  }

  // Media Processing Jobs (showing published jobs + 1 failed processing job for Admin inspection)
  const insertJob = db.prepare(`
    INSERT INTO media_jobs (id, episode_id, source_id, stage, status, progress_pct, attempts, error_json, log_summary, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertJob.run(
    'job-ooh-s1e1', 'ep-ooh-s1e1', null, 'published', 'completed', 100, 1, null,
    'ffprobe verified 1280x720 h264 + dual AAC; HLS 720p/360p + WebVTT published atomically.',
    isoNow, isoNow
  );
  insertJob.run(
    'job-ns-s1e4', 'ep-ns-s1e4', null, 'published', 'completed', 100, 1, null,
    'ffprobe verified 1280x720 h264 + dual AAC; HLS 720p/360p + WebVTT published atomically.',
    isoNow, isoNow
  );
  insertJob.run(
    'job-flats-s1e2-fail', 'ep-flats-s1e2', null, 'validate', 'failed', 35, 2,
    JSON.stringify({
      code: 'ERR_AUDIO_STREAM_MISSING',
      stage: 'validate',
      message: 'ffprobe found video stream (h264) without a valid audio track. Upload a muxed stereo master or attach clean audio.',
      retryable: true,
    }),
    'Inspection passed container check; validation rejected silent master before transcode.',
    isoNow, isoNow
  );

  // Live TV Channels & UTC Broadcast Schedules
  const insertChannel = db.prepare(`
    INSERT INTO channels (id, slug, name, is_demo_broadcast, stream_url, restart_window_minutes, tagline)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertChannel.run('ch-4-demo', 'channel-4-demo', 'Channel 4', 1, '/api/live/stream/channel-4-demo/index.m3u8', 0, 'Demo broadcast · Flagship stream');
  insertChannel.run('ch-4two-demo', 'four2-demo', 'Four2', 1, '/api/live/stream/four2-demo/index.m3u8', 15, 'Demo broadcast · Comedy & Youth (15m catch-up buffer)');
  insertChannel.run('ch-4film-demo', 'fourfilm-demo', 'FourFilm', 1, '/api/live/stream/fourfilm-demo/index.m3u8', 0, 'Demo broadcast · Independent Cinema');

  const insertSched = db.prepare(`
    INSERT INTO broadcast_schedules (id, channel_id, title, description, genre, starts_at_utc, ends_at_utc, series_slug)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const floorHour = new Date(now);
  floorHour.setUTCMinutes(0, 0, 0);
  const slot = (offsetMins: number) => new Date(floorHour.getTime() + offsetMins * 60_000).toISOString();

  insertSched.run('sch-1', 'ch-4-demo', 'Out of Hours: Live Preview Special', 'Extended preview of the new East London drama.', 'Drama', slot(-30), slot(30), 'out-of-hours');
  insertSched.run('sch-2', 'ch-4-demo', 'The Big Question', 'Live studio debate on UK housing and city night economies.', 'Documentaries', slot(30), slot(90), 'the-big-question');
  insertSched.run('sch-3', 'ch-4-demo', 'Night Shift', 'Acute admissions through the midnight handover.', 'Drama', slot(90), slot(150), 'night-shift');
  insertSched.run('sch-4', 'ch-4-demo', 'Wild Coast', 'Winter swells along the Cornish peninsula.', 'Documentaries', slot(150), slot(210), 'wild-coast');

  insertSched.run('sch-5', 'ch-4two-demo', 'Room for One More', 'Double bill from Hackney.', 'Comedy', slot(-15), slot(45), 'room-for-one-more');
  insertSched.run('sch-6', 'ch-4two-demo', 'East End Bakers', 'Heritage sourdough challenge.', 'Reality', slot(45), slot(105), 'east-end-bakers');

  insertSched.run('sch-7', 'ch-4film-demo', 'The Interview', 'Whitehall exit interview thriller.', 'Film', slot(-20), slot(75), 'the-interview');
  insertSched.run('sch-8', 'ch-4film-demo', 'Last Bus from Peckham', 'South East London late-night comedy.', 'Film', slot(75), slot(165), 'last-bus-from-peckham');

  // Seed Alex's Continue Watching (matching the reference image!)
  // Night Shift S1 E4 · 12 min left (progress ~75%)
  // The Big Question S3 E6 · 18 min left (progress ~65%)
  // Room for One More S2 E2 · 9 min left (progress ~65%)
  // Wild Coast S1 E1 · 47 min left (progress ~16%)
  const insertProgress = db.prepare(`
    INSERT INTO viewing_progress (id, profile_id, episode_id, resume_position_sec, accumulated_watch_sec, last_sequence_no, last_session_id, completed, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertProgress.run('vp-alex-ns', 'profile-alex', 'ep-ns-s1e4', 18, 18, 4, 'seed-sess-1', 0, new Date(now.getTime() - 60_000).toISOString());
  insertProgress.run('vp-alex-bq', 'profile-alex', 'ep-bq-s3e6', 16, 16, 3, 'seed-sess-2', 0, new Date(now.getTime() - 120_000).toISOString());
  insertProgress.run('vp-alex-rfom', 'profile-alex', 'ep-rfom-s2e2', 13, 13, 3, 'seed-sess-3', 0, new Date(now.getTime() - 180_000).toISOString());
  insertProgress.run('vp-alex-wc', 'profile-alex', 'ep-wc-s1e1', 4, 4, 1, 'seed-sess-4', 0, new Date(now.getTime() - 240_000).toISOString());

  // Seed Alex's My4 Watchlist (includes Out of Hours, South Circular, and Concrete & Clover [expired])
  const insertMy4 = db.prepare(`INSERT INTO watchlists (id, profile_id, series_id, created_at) VALUES (?, ?, ?, ?)`);
  insertMy4.run('wl-alex-1', 'profile-alex', 'ser-out-of-hours', isoNow);
  insertMy4.run('wl-alex-2', 'profile-alex', 'ser-south-circular', isoNow);
  insertMy4.run('wl-alex-3', 'profile-alex', 'ser-concrete-clover', isoNow);

  // Seed Audit Log
  db.prepare(`INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run('aud-1', 'editorial-desk@fourstream.demo', 'PUBLISH', 'series', 'ser-out-of-hours', 'Published Out of Hours v1 with 6 episodes and hero feature slot.', isoNow);
}
