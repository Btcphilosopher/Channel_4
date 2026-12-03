import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE,
  isAdminConfigured,
  issueAdminSessionToken,
  verifyEnvAdminPasscode,
} from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, checkRateLimit, clearSessionCookie, formatSessionCookie, verifyPassword } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`adm-login:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: 'Too many admin sign-in attempts' }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as { email?: string; passcode?: string; logout?: boolean } | null;
  if (body?.logout) {
    const res = NextResponse.json({ ok: true });
    res.headers.append('Set-Cookie', clearSessionCookie(ADMIN_COOKIE));
    return res;
  }

  const cfg = isAdminConfigured();
  if (!cfg.configured) {
    return NextResponse.json({ error: 'Admin setup required first.' }, { status: 400 });
  }

  const passcode = body?.passcode ?? '';
  if (cfg.viaEnv) {
    if (!verifyEnvAdminPasscode(passcode)) {
      return NextResponse.json({ error: 'Invalid admin passcode.' }, { status: 401 });
    }
    const token = issueAdminSessionToken('env-admin@fourstream.demo');
    const res = NextResponse.json({ ok: true, adminEmail: 'env-admin@fourstream.demo' });
    res.headers.append('Set-Cookie', formatSessionCookie(ADMIN_COOKIE, token, 60 * 60 * 12));
    return res;
  }

  const db = getDb();
  const email = body?.email?.trim().toLowerCase() ?? '';
  const admin = email
    ? (db.prepare("SELECT email, password_hash FROM users WHERE role = 'admin' AND email = ?").get(email) as
        | { email: string; password_hash: string }
        | undefined)
    : (db.prepare("SELECT email, password_hash FROM users WHERE role = 'admin' LIMIT 1").get() as
        | { email: string; password_hash: string }
        | undefined);

  if (!admin || !verifyPassword(passcode, admin.password_hash)) {
    return NextResponse.json({ error: 'Invalid admin credentials.' }, { status: 401 });
  }

  const token = issueAdminSessionToken(admin.email);
  const res = NextResponse.json({ ok: true, adminEmail: admin.email });
  res.headers.append('Set-Cookie', formatSessionCookie(ADMIN_COOKIE, token, 60 * 60 * 12));
  return res;
}
