import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { getProgrammeDetail } from '@/lib/catalogue';

export async function GET(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const ctx = await getAuthContext(req);
  const detail = getProgrammeDetail(slug, ctx.profile.id);
  if (!detail) {
    return NextResponse.json({ error: 'Programme not found' }, { status: 404 });
  }
  return NextResponse.json({
    ...detail,
    profile: ctx.profile,
    user: ctx.user,
  });
}
