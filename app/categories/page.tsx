import React, { Suspense } from 'react';
import { getAuthContext } from '@/lib/auth';
import { getBrandConfig, listProgrammes } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { DirectoryClient } from '@/components/DirectoryClient';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  const ctx = await getAuthContext();
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{ id: string; name: string; avatar_tone: string; maturity_limit: number }>;
  const brand = getBrandConfig();
  const { items, total } = listProgrammes({ profileId: ctx.profile.id, limit: 8, offset: 0 });

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050505]" />}>
      <DirectoryClient
        brand={brand}
        profile={ctx.profile}
        profiles={profiles}
        initialItems={items}
        initialTotal={total}
        pageTitle="CATEGORIES & COLLECTIONS"
        pageSubtitle="BROWSE BY GENRE"
      />
    </Suspense>
  );
}
