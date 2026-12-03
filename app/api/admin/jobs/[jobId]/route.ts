import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { cancelMediaJob, enqueueMediaPipeline, generateSampleUploadMp4 } from '@/lib/media-worker';
import { checkMutationOrigin } from '@/lib/security';
import crypto from 'node:crypto';
import fs from 'node:fs';

export async function POST(req: NextRequest, context: { params: Promise<{ jobId: string }> }) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const admin = await getAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  const { jobId } = await context.params;
  const body = (await req.json().catch(() => null)) as { action?: 'retry' | 'cancel' | 'repair_and_retry' } | null;
  const db = getDb();

  if (body?.action === 'cancel') {
    const cancelled = cancelMediaJob(jobId);
    return NextResponse.json({ ok: cancelled });
  }

  const job = db.prepare('SELECT * FROM media_jobs WHERE id = ?').get(jobId) as Record<string, unknown> | undefined;
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  const now = new Date().toISOString();
  let sourceId = job.source_id as string | null;

  if (body?.action === 'repair_and_retry' || !sourceId) {
    const filename = `repaired-${crypto.randomUUID().slice(0, 6)}.mp4`;
    const filePath = await generateSampleUploadMp4(filename, true);
    const sizeBytes = fs.statSync(filePath).size;
    sourceId = `src-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO media_sources (id, episode_id, filename, file_path, mime_type, size_bytes, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, 'video/mp4', ?, ?, ?)`
    ).run(sourceId, job.episode_id, filename, filePath, sizeBytes, admin.email, now);
  }

  db.prepare(
    `UPDATE media_jobs SET source_id = ?, stage = 'upload', status = 'queued', progress_pct = 5, attempts = attempts + 1, error_json = NULL, log_summary = 'Retrying media pipeline...', updated_at = ? WHERE id = ?`
  ).run(sourceId, now, jobId);

  enqueueMediaPipeline(jobId);
  return NextResponse.json({ ok: true, jobId });
}
