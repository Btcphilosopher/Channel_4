import React from 'react';
import { getAuthContext } from '@/lib/auth';
import { getBrandConfig } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { AccountClient } from '@/components/AccountClient';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const ctx = await getAuthContext();
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit, personalisation_enabled, captions_default, timezone FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{
      id: string;
      name: string;
      avatar_tone: string;
      maturity_limit: number;
      personalisation_enabled: number;
      captions_default: number;
      timezone: string;
    }>;

  const paymentEvents = db
    .prepare('SELECT id, idempotency_key, event_type, plan_tier, amount_pence, status, created_at FROM payment_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 10')
    .all(ctx.user.id) as Array<{
      id: string;
      idempotency_key: string;
      event_type: string;
      plan_tier: string;
      amount_pence: number;
      status: string;
      created_at: string;
    }>;

  const brand = getBrandConfig();

  return (
    <AccountClient
      brand={brand}
      initialUser={ctx.user}
      initialProfile={ctx.profile}
      initialProfiles={profiles}
      initialIsAuthUser={ctx.isAuthenticatedUser}
      initialPaymentEvents={paymentEvents}
    />
  );
}
