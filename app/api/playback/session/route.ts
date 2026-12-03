import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { evaluatePlaybackAccess } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, signToken } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ctx = await getAuthContext(req);
  const body = (await req.json().catch(() => null)) as { episodeId?: string; territory?: string } | null;
  const episodeId = body?.episodeId?.trim() ?? '';
  const territory = body?.territory?.trim() || 'GB';

  const access = evaluatePlaybackAccess({
    episodeId,
    profileId: ctx.profile.id,
    userTier: ctx.user.subscription_tier,
    maturityLimit: ctx.profile.maturity_limit,
    territory,
  });

  if (!access.allowed) {
    return NextResponse.json({ allowed: false, code: access.code, error: access.reason }, { status: 403 });
  }

  const ep = access.episode;
  const db = getDb();
  const clipSlug = String(ep.clip_slug || '');

  const sessionId = `ps-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 2 * 3600_000).toISOString();

  db.prepare(
    `INSERT INTO playback_sessions (id, profile_id, episode_id, last_sequence_no, started_at, expires_at)
     VALUES (?, ?, ?, 0, ?, ?)`
  ).run(sessionId, ctx.profile.id, episodeId, now.toISOString(), expiresAt);

  const playbackToken = signToken(
    {
      sid: sessionId,
      pid: ctx.profile.id,
      eid: episodeId,
      clipSlug,
      ter: territory,
    },
    'playback',
    7200
  );

  const renditions = db
    .prepare('SELECT id, label, width, height, bandwidth_bps, playlist_path FROM streaming_renditions WHERE episode_id = ? ORDER BY height DESC')
    .all(episodeId);
  const captions = db
    .prepare('SELECT id, language, label, kind, vtt_path FROM captions WHERE episode_id = ?')
    .all(episodeId);
  const audioTracks = db
    .prepare('SELECT id, language, label, is_audio_description, is_default FROM audio_tracks WHERE episode_id = ?')
    .all(episodeId);

  const progress = db
    .prepare('SELECT resume_position_sec, accumulated_watch_sec, completed FROM viewing_progress WHERE profile_id = ? AND episode_id = ?')
    .get(ctx.profile.id, episodeId) as
    | { resume_position_sec: number; accumulated_watch_sec: number; completed: number }
    | undefined;

  const nextEpisode = db
    .prepare(
      `SELECT id, episode_number, title FROM episodes
       WHERE series_id = ? AND episode_number > ? AND status = 'published'
       ORDER BY episode_number ASC LIMIT 1`
    )
    .get(ep.series_id, ep.episode_number) as { id: string; episode_number: number; title: string } | undefined;

  const showTestAd = ctx.user.subscription_tier === 'free';
  const adToken = showTestAd
    ? signToken({ sid: sessionId, pid: ctx.profile.id, clipSlug: 'test-advert-01' }, 'playback', 600)
    : null;

  return NextResponse.json({
    allowed: true,
    playbackSessionId: sessionId,
    expiresAt,
    manifestUrl: `/api/media/hls/${clipSlug}/master.m3u8?pt=${encodeURIComponent(playbackToken)}`,
    adManifestUrl: adToken ? `/api/media/hls/test-advert-01/master.m3u8?pt=${encodeURIComponent(adToken)}` : null,
    adLabel: showTestAd ? 'TEST ADVERT · Independent Demonstration' : null,
    episode: {
      id: String(ep.id),
      seriesId: String(ep.series_id),
      seriesSlug: String(ep.series_slug),
      seriesTitle: String(ep.series_title),
      seasonNumber: Number(ep.season_number ?? 1),
      episodeNumber: Number(ep.episode_number),
      title: String(ep.title),
      synopsis: String(ep.synopsis),
      durationSeconds: Number(ep.duration_seconds),
      displayDurationMinutes: Number(ep.display_duration_minutes),
      contentGuidance: ep.content_guidance ? String(ep.content_guidance) : null,
      introStartSec: ep.intro_start_sec !== null ? Number(ep.intro_start_sec) : null,
      introEndSec: ep.intro_end_sec !== null ? Number(ep.intro_end_sec) : null,
      imageUrl: ep.image_url ? String(ep.image_url) : null,
    },
    renditions,
    captions,
    audioTracks,
    resumePositionSec: progress && !progress.completed ? progress.resume_position_sec : 0,
    accumulatedWatchSec: progress?.accumulated_watch_sec ?? 0,
    nextEpisode: nextEpisode ?? null,
    captionsDefault: Boolean(ctx.profile.captions_default),
  });
}
