import React from 'react';
import { getAdminSession, getAuthContext, isAdminConfigured } from '@/lib/auth';
import { getBrandConfig } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { AdminClient } from '@/components/AdminClient';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const ctx = await getAuthContext();
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{ id: string; name: string; avatar_tone: string; maturity_limit: number }>;
  const brand = getBrandConfig();
  const cfg = isAdminConfigured();
  const session = await getAdminSession();

  return (
    <AdminClient
      brand={brand}
      profile={ctx.profile}
      profiles={profiles}
      initialStatus={{
        configured: cfg.configured,
        viaEnv: cfg.viaEnv,
        authenticated: Boolean(session),
        adminEmail: session?.email ?? cfg.adminEmail,
      }}
    />
  );
}
