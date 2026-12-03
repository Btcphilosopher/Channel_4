import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkMutationOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const admin = await getAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    brandName?: string;
    shortMark?: string;
    myListLabel?: string;
    footerNotice?: string;
  } | null;

  const db = getDb();
  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO site_config (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );

  db.transaction(() => {
    if (body?.brandName) upsert.run('brand_name', body.brandName.trim().slice(0, 32), now);
    if (body?.shortMark) upsert.run('short_mark', body.shortMark.trim().slice(0, 4), now);
    if (body?.myListLabel) upsert.run('my_list_label', body.myListLabel.trim().slice(0, 12), now);
    if (body?.footerNotice) upsert.run('footer_notice', body.footerNotice.trim().slice(0, 80), now);

    db.prepare(
      `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
       VALUES (?, ?, 'UPDATE_BRANDING', 'site_config', 'branding', 'Updated configurable brand identity settings.', ?)`
    ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, admin.email, now);
  })();

  return NextResponse.json({ ok: true });
}
