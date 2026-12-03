import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { listProgrammes } from '@/lib/catalogue';
import { checkRateLimit } from '@/lib/security';

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`cat:${ip}`, 120, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }
  const ctx = await getAuthContext(req);
  const sp = req.nextUrl.searchParams;
  const q = sp.get('q') ?? undefined;
  const genre = sp.get('genre') ?? undefined;
  const format = sp.get('format') ?? undefined;
  const collection = sp.get('collection') ?? undefined;
  const sort = sp.get('sort') ?? 'featured';
  const page = Math.max(1, Number(sp.get('page') ?? 1) || 1);
  const pageSize = Math.min(24, Math.max(4, Number(sp.get('pageSize') ?? 8) || 8));

  const { items, total } = listProgrammes({
    profileId: ctx.profile.id,
    q,
    genre,
    format,
    collection,
    sort,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });

  // Transparent recommendation reasons (respecting profile personalisation toggle)
  const personaliseParam = sp.get('personalise');
  const personalisationActive =
    personaliseParam !== null ? personaliseParam === '1' : Boolean(ctx.profile.personalisation_enabled);

  const enriched = items.map((item) => {
    const reasons: string[] = [];
    if (item.editorial_collection) reasons.push(`Editorial: ${item.editorial_collection}`);
    if (personalisationActive && item.genre === 'Drama') reasons.push('Genre match');
    if (item.featured_rank <= 4) reasons.push('Featured freshness');
    return {
      ...item,
      recommendation_reason: reasons.length > 0 ? reasons.join(' · ') : 'Alphabetical & editorial order',
    };
  });

  return NextResponse.json({
    items: enriched,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    personalisationActive,
  });
}
