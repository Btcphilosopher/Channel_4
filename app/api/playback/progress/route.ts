import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ctx = await getAuthContext(req);
  const body = (await req.json().catch(() => null)) as {
    episodeId?: string;
    playbackSessionId?: string;
    sequenceNo?: number;
    positionSec?: number;
    deltaWatchSec?: number;
    restart?: boolean;
  } | null;

  const episodeId = body?.episodeId?.trim() ?? '';
  const sessionId = body?.playbackSessionId?.trim() ?? '';
  const sequenceNo = Number(body?.sequenceNo ?? 0);
  const positionSec = Math.max(0, Math.round(Number(body?.positionSec ?? 0)));
  const deltaWatchSec = Math.min(30, Math.max(0, Math.round(Number(body?.deltaWatchSec ?? 0))));
  const restart = Boolean(body?.restart);

  if (!episodeId || !sessionId || !Number.isFinite(sequenceNo) || sequenceNo < 1) {
    return NextResponse.json({ error: 'Invalid progress payload.' }, { status: 400 });
  }

  const db = getDb();
  const session = db
    .prepare('SELECT id, profile_id, episode_id, last_sequence_no FROM playback_sessions WHERE id = ? AND profile_id = ? AND episode_id = ?')
    .get(sessionId, ctx.profile.id, episodeId) as
    | { id: string; profile_id: string; episode_id: string; last_sequence_no: number }
    | undefined;

  if (!session) {
    return NextResponse.json({ error: 'Playback session not found for active profile.' }, { status: 404 });
  }

  // Conflict policy:
  // 1. Within the same session, reject duplicate or out-of-order delayed updates (sequenceNo <= last_sequence_no).
  // 2. Across multiple devices/sessions, latest valid sequence update wins for resume_position_sec, while accumulated_watch_sec only increments monotonically.
  if (sequenceNo <= session.last_sequence_no) {
    return NextResponse.json({
      ok: true,
      ignoredAsStaleOrDuplicate: true,
      acceptedSequenceNo: session.last_sequence_no,
    });
  }

  const ep = db.prepare('SELECT duration_seconds FROM episodes WHERE id = ?').get(episodeId) as { duration_seconds: number } | undefined;
  const dur = Math.max(1, ep?.duration_seconds ?? 20);
  const clampedPos = restart ? 0 : Math.min(dur, positionSec);
  const completed = !restart && clampedPos >= Math.max(1, dur - 2) ? 1 : 0;
  const now = new Date().toISOString();

  const existing = db
    .prepare('SELECT id, accumulated_watch_sec FROM viewing_progress WHERE profile_id = ? AND episode_id = ?')
    .get(ctx.profile.id, episodeId) as { id: string; accumulated_watch_sec: number } | undefined;

  db.transaction(() => {
    db.prepare('UPDATE playback_sessions SET last_sequence_no = ? WHERE id = ?').run(sequenceNo, sessionId);

    if (existing) {
      db.prepare(
        `UPDATE viewing_progress
         SET resume_position_sec = ?,
             accumulated_watch_sec = ?,
             last_sequence_no = ?,
             last_session_id = ?,
             completed = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        clampedPos,
        existing.accumulated_watch_sec + deltaWatchSec,
        sequenceNo,
        sessionId,
        completed,
        now,
        existing.id
      );
    } else {
      db.prepare(
        `INSERT INTO viewing_progress (id, profile_id, episode_id, resume_position_sec, accumulated_watch_sec, last_sequence_no, last_session_id, completed, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `vp-${crypto.randomUUID().slice(0, 10)}`,
        ctx.profile.id,
        episodeId,
        clampedPos,
        deltaWatchSec,
        sequenceNo,
        sessionId,
        completed,
        now
      );
    }
  })();

  return NextResponse.json({
    ok: true,
    resumePositionSec: clampedPos,
    accumulatedWatchSec: (existing?.accumulated_watch_sec ?? 0) + deltaWatchSec,
    completed: Boolean(completed),
    acceptedSequenceNo: sequenceNo,
  });
}
