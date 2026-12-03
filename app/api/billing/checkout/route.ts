import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const ctx = await getAuthContext(req);
  const body = (await req.json().catch(() => null)) as {
    planTier?: 'free' | 'plus';
    idempotencyKey?: string;
    paymentMethod?: string;
  } | null;

  const planTier = body?.planTier === 'plus' ? 'plus' : 'free';
  const idempotencyKey = body?.idempotencyKey?.trim() || `sim-${ctx.user.id}-${planTier}-${Date.now()}`;

  const db = getDb();
  // Idempotent payment event handling
  const existing = db
    .prepare('SELECT * FROM payment_events WHERE idempotency_key = ?')
    .get(idempotencyKey) as Record<string, unknown> | undefined;
  if (existing) {
    return NextResponse.json({
      ok: true,
      idempotentReplay: true,
      event: existing,
      subscriptionTier: ctx.user.subscription_tier,
    });
  }

  const amountPence = planTier === 'plus' ? 499 : 0;
  const now = new Date().toISOString();
  const eventId = `pay-${crypto.randomUUID().slice(0, 10)}`;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO payment_events (id, idempotency_key, user_id, event_type, plan_tier, amount_pence, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'verified_sandbox', ?)`
    ).run(eventId, idempotencyKey, ctx.user.id, planTier === 'plus' ? 'subscription.activated' : 'subscription.downgraded', planTier, amountPence, now);

    db.prepare('UPDATE users SET subscription_tier = ? WHERE id = ?').run(planTier, ctx.user.id);
  })();

  return NextResponse.json({
    ok: true,
    idempotentReplay: false,
    subscriptionTier: planTier,
    eventId,
  });
}
