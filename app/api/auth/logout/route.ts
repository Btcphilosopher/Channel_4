import { NextRequest, NextResponse } from 'next/server';
import { PROFILE_COOKIE, SESSION_COOKIE } from '@/lib/auth';
import { checkMutationOrigin, clearSessionCookie } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true });
  res.headers.append('Set-Cookie', clearSessionCookie(SESSION_COOKIE));
  res.headers.append('Set-Cookie', clearSessionCookie(PROFILE_COOKIE));
  return res;
}
