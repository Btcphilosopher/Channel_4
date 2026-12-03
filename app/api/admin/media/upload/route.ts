import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { enqueueMediaPipeline, generateSampleUploadMp4 } from '@/lib/media-worker';
import { checkMutationOrigin, checkRateLimit, safeResolveInside } from '@/lib/security';

const UPLOADS_ROOT = path.resolve(process.cwd(), '.data', 'uploads');
const ALLOWED_EXT = new Set(['.mp4', '.mov', '.webm']);
const MAX_BYTES = 50 * 1024 * 1024;

export async function POST(req: NextRequest) {
  if (!checkMutationOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const admin = await getAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }
  if (!checkRateLimit(`upload:${admin.email}`, 12, 60_000)) {
    return NextResponse.json({ error: 'Upload rate limit reached' }, { status: 429 });
  }

  const contentType = req.headers.get('content-type') || '';
  const db = getDb();
  const now = new Date().toISOString();

  let episodeId = '';
  let storedFilename = '';
  let storedPath = '';
  let mimeType = 'video/mp4';
  let sizeBytes = 0;

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    episodeId = String(form.get('episodeId') ?? '').trim();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Video file is required.' }, { status: 400 });
    }
    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return NextResponse.json({ error: 'Restricted upload: only .mp4, .mov, or .webm masters allowed.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES || file.size === 0) {
      return NextResponse.json({ error: 'File must be between 1 byte and 50 MB.' }, { status: 400 });
    }
    fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
    storedFilename = `upload-${crypto.randomUUID().slice(0, 8)}${ext}`;
    const resolved = safeResolveInside(UPLOADS_ROOT, storedFilename);
    if (!resolved) return NextResponse.json({ error: 'Invalid storage path' }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(resolved, bytes);
    storedPath = resolved;
    mimeType = file.type || 'video/mp4';
    sizeBytes = bytes.length;
  } else {
    const body = (await req.json().catch(() => null)) as { episodeId?: string; simulateBrokenAudio?: boolean } | null;
    episodeId = body?.episodeId?.trim() ?? '';
    storedFilename = `sample-${crypto.randomUUID().slice(0, 8)}.mp4`;
    storedPath = await generateSampleUploadMp4(storedFilename, !body?.simulateBrokenAudio);
    sizeBytes = fs.statSync(storedPath).size;
  }

  const ep = db.prepare('SELECT id, title FROM episodes WHERE id = ?').get(episodeId) as { id: string; title: string } | undefined;
  if (!ep) {
    return NextResponse.json({ error: 'Target episode not found.' }, { status: 404 });
  }

  const sourceId = `src-${crypto.randomUUID().slice(0, 8)}`;
  const jobId = `job-${crypto.randomUUID().slice(0, 8)}`;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO media_sources (id, episode_id, filename, file_path, mime_type, size_bytes, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(sourceId, episodeId, storedFilename, storedPath, mimeType, sizeBytes, admin.email, now);

    db.prepare(
      `INSERT INTO media_jobs (id, episode_id, source_id, stage, status, progress_pct, attempts, log_summary, created_at, updated_at)
       VALUES (?, ?, ?, 'upload', 'queued', 5, 1, 'Upload verified; queued for ffprobe inspection and HLS packaging.', ?, ?)`
    ).run(jobId, episodeId, sourceId, now, now);

    db.prepare(
      `INSERT INTO audit_logs (id, actor_email, action, entity_type, entity_id, detail, created_at)
       VALUES (?, ?, 'UPLOAD_MEDIA', 'media_job', ?, ?, ?)`
    ).run(`aud-${crypto.randomUUID().slice(0, 8)}`, admin.email, jobId, `Queued media pipeline for ${ep.title}.`, now);
  })();

  enqueueMediaPipeline(jobId);
  return NextResponse.json({ ok: true, jobId, sourceId });
}
