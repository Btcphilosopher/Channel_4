import crypto from 'node:crypto';
import path from 'node:path';
import type { NextRequest } from 'next/server';

const globalForSecrets = globalThis as unknown as {
  __ephemeralSessionSecret?: string;
  __ephemeralPlaybackSecret?: string;
  __rateLimitStore?: Map<string, number[]>;
};

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!globalForSecrets.__ephemeralSessionSecret) {
    globalForSecrets.__ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForSecrets.__ephemeralSessionSecret;
}

function getPlaybackSecret(): string {
  if (process.env.PLAYBACK_TOKEN_SECRET && process.env.PLAYBACK_TOKEN_SECRET.length >= 16) {
    return process.env.PLAYBACK_TOKEN_SECRET;
  }
  if (!globalForSecrets.__ephemeralPlaybackSecret) {
    globalForSecrets.__ephemeralPlaybackSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForSecrets.__ephemeralPlaybackSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signToken(payload: Record<string, unknown>, kind: 'session' | 'playback', ttlSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = base64UrlEncode(JSON.stringify({ ...payload, exp }));
  const secret = kind === 'session' ? getSessionSecret() : getPlaybackSecret();
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyToken<T extends Record<string, unknown>>(token: string, kind: 'session' | 'playback'): (T & { exp: number }) | null {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const secret = kind === 'session' ? getSessionSecret() : getPlaybackSecret();
  const expectedSig = base64UrlEncode(crypto.createHmac('sha256', secret).update(body).digest());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as T & { exp: number };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  if (!globalForSecrets.__rateLimitStore) {
    globalForSecrets.__rateLimitStore = new Map();
  }
  const now = Date.now();
  const list = globalForSecrets.__rateLimitStore.get(key) ?? [];
  const valid = list.filter((ts) => now - ts < windowMs);
  if (valid.length >= maxRequests) {
    globalForSecrets.__rateLimitStore.set(key, valid);
    return false;
  }
  valid.push(now);
  globalForSecrets.__rateLimitStore.set(key, valid);
  return true;
}

export function checkMutationOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  const requestedWith = req.headers.get('x-requested-with');
  if (requestedWith === 'XMLHttpRequest' || requestedWith === 'FourStreamApp') {
    return true;
  }
  if (!origin) return true; // Same-origin server calls or non-browser tests
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export function safeResolveInside(baseDir: string, ...segments: string[]): string | null {
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, ...segments);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return target;
}

export function redactForLog(record: Record<string, unknown>): Record<string, unknown> {
  const redactedKeys = new Set(['password', 'passwordHash', 'token', 'secret', 'authorization', 'cookie', 'viewingHistory']);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (redactedKeys.has(k) || k.toLowerCase().includes('token') || k.toLowerCase().includes('secret')) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function formatSessionCookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function clearSessionCookie(name: string): string {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}
