import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import crypto from 'node:crypto';
import { getDb } from './db';
import { signToken, verifyToken } from './security';

export const SESSION_COOKIE = 'fourstream_session';
export const PROFILE_COOKIE = 'fourstream_profile';
export const ADMIN_COOKIE = 'fourstream_admin';

export interface AuthContext {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    subscription_tier: string;
  };
  profile: {
    id: string;
    user_id: string;
    name: string;
    avatar_tone: string;
    maturity_limit: number;
    personalisation_enabled: number;
    captions_default: number;
    timezone: string;
  };
  isAuthenticatedUser: boolean;
}

export async function getAuthContext(req?: NextRequest): Promise<AuthContext> {
  const db = getDb();
  let userId = 'user-demo-1';
  let isAuthenticatedUser = false;

  let token: string | undefined;
  if (req) {
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      token = req.cookies.get(SESSION_COOKIE)?.value;
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE)?.value;
  }

  if (token) {
    const verified = verifyToken<{ userId: string }>(token, 'session');
    if (verified?.userId) {
      const found = db
        .prepare('SELECT id, email, name, role, subscription_tier FROM users WHERE id = ?')
        .get(verified.userId) as AuthContext['user'] | undefined;
      if (found) {
        userId = found.id;
        isAuthenticatedUser = true;
      }
    }
  }

  const user = db
    .prepare('SELECT id, email, name, role, subscription_tier FROM users WHERE id = ?')
    .get(userId) as AuthContext['user'];

  let requestedProfileId: string | undefined;
  if (req) {
    requestedProfileId = req.cookies.get(PROFILE_COOKIE)?.value;
  } else {
    const cookieStore = await cookies();
    requestedProfileId = cookieStore.get(PROFILE_COOKIE)?.value;
  }

  let profile = requestedProfileId
    ? (db
        .prepare('SELECT * FROM profiles WHERE id = ? AND user_id = ?')
        .get(requestedProfileId, user.id) as AuthContext['profile'] | undefined)
    : undefined;

  if (!profile) {
    profile = db
      .prepare('SELECT * FROM profiles WHERE user_id = ? ORDER BY created_at ASC LIMIT 1')
      .get(user.id) as AuthContext['profile'] | undefined;
  }

  if (!profile) {
    const newId = `prof-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO profiles (id, user_id, name, avatar_tone, maturity_limit, personalisation_enabled, captions_default, timezone, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId, user.id, user.name.split(' ')[0] || 'Viewer', '#c8ff00', 18, 1, 0, 'Europe/London', new Date().toISOString());
    profile = db.prepare('SELECT * FROM profiles WHERE id = ?').get(newId) as AuthContext['profile'];
  }

  return { user, profile, isAuthenticatedUser };
}

export function issueUserSessionToken(userId: string): string {
  return signToken({ userId, kind: 'viewer' }, 'session', 60 * 60 * 24 * 7);
}

export function isAdminConfigured(): { configured: boolean; viaEnv: boolean; adminEmail: string | null } {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0) {
    return { configured: true, viaEnv: true, adminEmail: 'env-admin@fourstream.demo' };
  }
  const db = getDb();
  const admin = db.prepare("SELECT email FROM users WHERE role = 'admin' LIMIT 1").get() as { email: string } | undefined;
  return { configured: Boolean(admin), viaEnv: false, adminEmail: admin?.email ?? null };
}

export async function getAdminSession(req?: NextRequest): Promise<{ email: string; role: string } | null> {
  let token: string | undefined;
  if (req) {
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      token = req.cookies.get(ADMIN_COOKIE)?.value;
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(ADMIN_COOKIE)?.value;
  }
  if (!token) return null;
  const verified = verifyToken<{ adminEmail: string; role: string }>(token, 'session');
  if (!verified || verified.role !== 'admin') return null;
  return { email: verified.adminEmail, role: 'admin' };
}

export function issueAdminSessionToken(adminEmail: string): string {
  return signToken({ adminEmail, role: 'admin' }, 'session', 60 * 60 * 12);
}

export function verifyEnvAdminPasscode(passcode: string): boolean {
  const expected = process.env.ADMIN_PASSCODE;
  if (!expected || expected.length === 0) return false;
  const a = Buffer.from(passcode);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
