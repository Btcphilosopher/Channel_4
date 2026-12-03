import { NextRequest, NextResponse } from 'next/server';
import { issueUserSessionToken, PROFILE_COOKIE, SESSION_COOKIE } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, checkRateLimit, formatSessionCookie, verifyPassword } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`login:${ip}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Too many sign-in attempts' }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as { email?: string; password?: string; demoHousehold?: boolean } | null;
  const db = getDb();

  if (body?.demoHousehold) {
    const token = issueUserSessionToken('user-demo-1');
    const res = NextResponse.json({ ok: true, mode: 'demo-household' });
    res.headers.append('Set-Cookie', formatSessionCookie(SESSION_COOKIE, token, 60 * 60 * 24 * 7));
    res.headers.append('Set-Cookie', formatSessionCookie(PROFILE_COOKIE, 'profile-alex', 60 * 60 * 24 * 30));
    return res;
  }

  const email = body?.email?.trim().toLowerCase() ?? '';
  const password = body?.password ?? '';

  const user = db
    .prepare('SELECT id, email, name, password_hash, role FROM users WHERE email = ?')
    .get(email) as { id: string; email: string; name: string; password_hash: string; role: string } | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
  }

  const firstProfile = db
    .prepare('SELECT id FROM profiles WHERE user_id = ? ORDER BY created_at ASC LIMIT 1')
    .get(user.id) as { id: string } | undefined;

  const token = issueUserSessionToken(user.id);
  const res = NextResponse.json({ ok: true, user: { id: user.id, email: user.email, name: user.name } });
  res.headers.append('Set-Cookie', formatSessionCookie(SESSION_COOKIE, token, 60 * 60 * 24 * 7));
  if (firstProfile) {
    res.headers.append('Set-Cookie', formatSessionCookie(PROFILE_COOKIE, firstProfile.id, 60 * 60 * 24 * 30));
  }
  return res;
}
