import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, PROFILE_COOKIE } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin, formatSessionCookie } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ctx = await getAuthContext(req);
  const body = (await req.json().catch(() => null)) as { profileId?: string } | null;
  const profileId = body?.profileId?.trim() ?? '';

  const db = getDb();
  const target = db
    .prepare('SELECT id, name FROM profiles WHERE id = ? AND user_id = ?')
    .get(profileId, ctx.user.id) as { id: string; name: string } | undefined;

  if (!target) {
    return NextResponse.json({ error: 'Profile not found on current account.' }, { status: 404 });
  }

  const res = NextResponse.json({ ok: true, profile: target });
  res.headers.append('Set-Cookie', formatSessionCookie(PROFILE_COOKIE, target.id, 60 * 60 * 24 * 30));
  return res;
}
