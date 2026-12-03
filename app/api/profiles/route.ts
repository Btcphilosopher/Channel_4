import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, PROFILE_COOKIE } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, formatSessionCookie } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ctx = await getAuthContext(req);
  const db = getDb();
  const body = (await req.json().catch(() => null)) as {
    action?: 'create' | 'update_preferences' | 'reset_history';
    name?: string;
    avatar_tone?: string;
    maturity_limit?: number;
    personalisation_enabled?: boolean;
    captions_default?: boolean;
    timezone?: string;
  } | null;

  if (body?.action === 'create') {
    const name = body.name?.trim() ?? '';
    if (name.length < 1 || name.length > 24) {
      return NextResponse.json({ error: 'Profile name must be 1 to 24 characters.' }, { status: 400 });
    }
    const existingCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM profiles WHERE user_id = ?').get(ctx.user.id) as { cnt: number }
    ).cnt;
    if (existingCount >= 6) {
      return NextResponse.json({ error: 'Maximum 6 profiles per account.' }, { status: 400 });
    }
    const id = `prof-${crypto.randomUUID().slice(0, 8)}`;
    const maturity = [0, 12, 15, 18].includes(Number(body.maturity_limit)) ? Number(body.maturity_limit) : 18;
    const tone = ['#c8ff00', '#c59af2', '#38bdf8', '#fb923c'].includes(body.avatar_tone ?? '')
      ? String(body.avatar_tone)
      : '#c8ff00';

    db.prepare(
      `INSERT INTO profiles (id, user_id, name, avatar_tone, maturity_limit, personalisation_enabled, captions_default, timezone, created_at)
       VALUES (?, ?, ?, ?, ?, 1, 0, 'Europe/London', ?)`
    ).run(id, ctx.user.id, name, tone, maturity, new Date().toISOString());

    const res = NextResponse.json({ ok: true, profileId: id });
    res.headers.append('Set-Cookie', formatSessionCookie(PROFILE_COOKIE, id, 60 * 60 * 24 * 30));
    return res;
  }

  if (body?.action === 'update_preferences') {
    const personalisation = body.personalisation_enabled ? 1 : 0;
    const captions = body.captions_default ? 1 : 0;
    const tz = ['Europe/London', 'UTC', 'America/New_York'].includes(body.timezone ?? '')
      ? String(body.timezone)
      : ctx.profile.timezone;
    db.prepare(
      `UPDATE profiles SET personalisation_enabled = ?, captions_default = ?, timezone = ? WHERE id = ? AND user_id = ?`
    ).run(personalisation, captions, tz, ctx.profile.id, ctx.user.id);
    return NextResponse.json({ ok: true });
  }

  if (body?.action === 'reset_history') {
    db.prepare('DELETE FROM viewing_progress WHERE profile_id = ?').run(ctx.profile.id);
    db.prepare('DELETE FROM playback_sessions WHERE profile_id = ?').run(ctx.profile.id);
    return NextResponse.json({ ok: true, clearedProfileId: ctx.profile.id });
  }

  return NextResponse.json({ error: 'Unsupported profile action' }, { status: 400 });
}
