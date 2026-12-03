import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { issueUserSessionToken, PROFILE_COOKIE, SESSION_COOKIE } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, checkRateLimit, formatSessionCookie, hashPassword } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`reg:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: 'Too many registration attempts' }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as { email?: string; name?: string; password?: string } | null;
  const email = body?.email?.trim().toLowerCase() ?? '';
  const name = body?.name?.trim() ?? '';
  const password = body?.password ?? '';

  if (!email.includes('@') || name.length < 2 || password.length < 8) {
    return NextResponse.json(
      { error: 'Provide a valid email, display name, and a password of at least 8 characters.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return NextResponse.json({ error: 'An account with that email already exists.' }, { status: 409 });
  }

  const userId = `usr-${crypto.randomUUID().slice(0, 12)}`;
  const profileId = `prof-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, role, subscription_tier, created_at) VALUES (?, ?, ?, ?, 'viewer', 'free', ?)`
    ).run(userId, email, name, passwordHash, now);

    db.prepare(
      `INSERT INTO profiles (id, user_id, name, avatar_tone, maturity_limit, personalisation_enabled, captions_default, timezone, created_at)
       VALUES (?, ?, ?, '#c8ff00', 18, 1, 0, 'Europe/London', ?)`
    ).run(profileId, userId, name.split(' ')[0] || 'Viewer', now);
  })();

  const token = issueUserSessionToken(userId);
  const res = NextResponse.json({ ok: true, userId, profileId });
  res.headers.append('Set-Cookie', formatSessionCookie(SESSION_COOKIE, token, 60 * 60 * 24 * 7));
  res.headers.append('Set-Cookie', formatSessionCookie(PROFILE_COOKIE, profileId, 60 * 60 * 24 * 30));
  return res;
}
