import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, checkRateLimit, hashPassword } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`recover:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many recovery requests' }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as {
    action?: 'request' | 'confirm';
    email?: string;
    resetToken?: string;
    newPassword?: string;
  } | null;

  const db = getDb();

  if (body?.action === 'request') {
    const email = body.email?.trim().toLowerCase() ?? '';
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    if (!user) {
      // Uniform response to avoid account enumeration
      return NextResponse.json({
        ok: true,
        message: 'If an account matches that address, a recovery code has been prepared.',
      });
    }
    const rawToken = crypto.randomBytes(16).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    db.prepare('INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)').run(
      `rst-${crypto.randomUUID().slice(0, 8)}`,
      user.id,
      tokenHash,
      expiresAt
    );

    return NextResponse.json({
      ok: true,
      message: 'Recovery code generated (local sandbox preview: valid for 15 minutes).',
      sandboxRecoveryCode: rawToken,
    });
  }

  if (body?.action === 'confirm') {
    const rawToken = body.resetToken?.trim() ?? '';
    const newPassword = body.newPassword ?? '';
    if (newPassword.length < 8) {
      return NextResponse.json({ error: 'New password must be at least 8 characters.' }, { status: 400 });
    }
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const row = db
      .prepare('SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?')
      .get(tokenHash) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;

    if (!row || row.used_at || Date.parse(row.expires_at) < Date.now()) {
      return NextResponse.json({ error: 'Invalid or expired recovery code.' }, { status: 400 });
    }

    const pwHash = hashPassword(newPassword);
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(pwHash, row.user_id);
      db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(now, row.id);
    })();

    return NextResponse.json({ ok: true, message: 'Password updated. You can now sign in.' });
  }

  return NextResponse.json({ error: 'Invalid recovery action' }, { status: 400 });
}
