import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, isAdminConfigured } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req);
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit, personalisation_enabled, captions_default, timezone FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id);
  const paymentEvents = db
    .prepare('SELECT id, idempotency_key, event_type, plan_tier, amount_pence, status, created_at FROM payment_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 10')
    .all(ctx.user.id);

  return NextResponse.json({
    user: ctx.user,
    profile: ctx.profile,
    profiles,
    isAuthenticatedUser: ctx.isAuthenticatedUser,
    paymentEvents,
    adminStatus: isAdminConfigured(),
  });
}
