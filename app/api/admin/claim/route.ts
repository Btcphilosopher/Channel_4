import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE, isAdminConfigured, issueAdminSessionToken } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, checkRateLimit, formatSessionCookie, hashPassword } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`adm-claim:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const cfg = isAdminConfigured();
  if (cfg.configured) {
    return NextResponse.json(
      { error: 'Studio Admin credentials are already configured. Please sign in.' },
      { status: 409 }
    );
  }

  const body = (await req.json().catch(() => null)) as { email?: string; passcode?: string } | null;
  const email = body?.email?.trim().toLowerCase() || 'studio-admin@fourstream.demo';
  const passcode = body?.passcode ?? '';

  if (!email.includes('@') || passcode.length < 8) {
    return NextResponse.json(
      { error: 'Enter a valid email and an admin passcode of at least 8 characters.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(passcode);

  const tx = db.transaction(() => {
    const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    if (existingAdmin) {
      throw new Error('ALREADY_CLAIMED');
    }
    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    if (existingEmail) {
      db.prepare("UPDATE users SET role = 'admin', password_hash = ? WHERE id = ?").run(passwordHash, existingEmail.id);
    } else {
      db.prepare(
        `INSERT INTO users (id, email, name, password_hash, role, subscription_tier, created_at)
         VALUES (?, ?, 'Studio Admin', ?, 'admin', 'plus', ?)`
      ).run(`adm-${crypto.randomUUID().slice(0, 8)}`, email, passwordHash, now);
    }
    db.prepare(
      `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
       VALUES (?, ?, 'ADMIN_CLAIM', 'auth', 'studio-admin', 'First-run Studio Admin credentials claimed.', ?)`
    ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, email, now);
  });

  try {
    tx();
  } catch {
    return NextResponse.json({ error: 'Studio Admin credentials already claimed.' }, { status: 409 });
  }

  const token = issueAdminSessionToken(email);
  const res = NextResponse.json({ ok: true, adminEmail: email });
  res.headers.append('Set-Cookie', formatSessionCookie(ADMIN_COOKIE, token, 60 * 60 * 12));
  return res;
}
