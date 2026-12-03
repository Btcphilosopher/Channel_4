import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { getDb } from './db';
import { safeResolveInside } from './security';

const execFileAsync = promisify(execFile);

const UPLOADS_ROOT = path.resolve(process.cwd(), '.data', 'uploads');
const HLS_ROOT = path.resolve(process.cwd(), '.data', 'hls');
const CAPTIONS_ROOT = path.resolve(process.cwd(), 'public', 'media', 'captions');

const globalWorkers = globalThis as unknown as {
  __activeMediaProcesses?: Map<string, { child?: ChildProcess; cancelled: boolean }>;
};

function getProcessRegistry() {
  if (!globalWorkers.__activeMediaProcesses) {
    globalWorkers.__activeMediaProcesses = new Map();
  }
  return globalWorkers.__activeMediaProcesses;
}

function updateJob(
  jobId: string,
  fields: {
    stage?: string;
    status?: string;
    progress_pct?: number;
    error_json?: string | null;
    log_summary?: string;
  }
) {
  const db = getDb();
  const sets: string[] = ['updated_at = ?'];
  const vals: unknown[] = [new Date().toISOString()];
  if (fields.stage !== undefined) {
    sets.push('stage = ?');
    vals.push(fields.stage);
  }
  if (fields.status !== undefined) {
    sets.push('status = ?');
    vals.push(fields.status);
  }
  if (fields.progress_pct !== undefined) {
    sets.push('progress_pct = ?');
    vals.push(fields.progress_pct);
  }
  if (fields.error_json !== undefined) {
    sets.push('error_json = ?');
    vals.push(fields.error_json);
  }
  if (fields.log_summary !== undefined) {
    sets.push('log_summary = ?');
    vals.push(fields.log_summary);
  }
  vals.push(jobId);
  db.prepare(`UPDATE media_jobs SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
}

function runSpawned(jobId: string, bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const reg = getProcessRegistry();
    const state = reg.get(jobId);
    if (state?.cancelled) {
      reject(new Error('JOB_CANCELLED'));
      return;
    }
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    if (state) state.child = child;
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 4000) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (state?.cancelled) {
        reject(new Error('JOB_CANCELLED'));
      } else if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-400)}`));
      }
    });
  });
}

export function cancelMediaJob(jobId: string): boolean {
  const reg = getProcessRegistry();
  const entry = reg.get(jobId);
  if (entry) {
    entry.cancelled = true;
    if (entry.child && !entry.child.killed) {
      entry.child.kill('SIGTERM');
    }
  }
  const db = getDb();
  const job = db.prepare('SELECT id, status FROM media_jobs WHERE id = ?').get(jobId) as { id: string; status: string } | undefined;
  if (!job) return false;
  if (job.status === 'queued' || job.status === 'running') {
    updateJob(jobId, {
      stage: 'cancelled',
      status: 'cancelled',
      log_summary: 'Cancelled by Studio Admin operator.',
    });
    return true;
  }
  return false;
}

export async function generateSampleUploadMp4(targetFilename: string, includeAudio = true): Promise<string> {
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
  const resolved = safeResolveInside(UPLOADS_ROOT, path.basename(targetFilename));
  if (!resolved) throw new Error('Invalid upload target path');

  const args = [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=24:duration=12',
  ];
  if (includeAudio) {
    args.push('-f', 'lavfi', '-i', 'sine=frequency=261.63:sample_rate=48000:duration=12');
  }
  args.push(
    '-vf', "drawbox=x=32:y=32:w=420:h=44:color=black@0.75:t=fill,drawtext=text='STUDIO UPLOAD SAMPLE':fontcolor=0xc8ff00:fontsize=20:x=48:y=44",
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
  );
  if (includeAudio) {
    args.push('-c:a', 'aac', '-b:a', '128k', '-shortest');
  } else {
    args.push('-an');
  }
  args.push(resolved);
  await execFileAsync('ffmpeg', args);
  return resolved;
}

export function enqueueMediaPipeline(jobId: string): void {
  const reg = getProcessRegistry();
  reg.set(jobId, { cancelled: false });
  // Run asynchronously in background worker loop without blocking HTTP response
  setImmediate(() => {
    void processMediaJob(jobId).finally(() => {
      reg.delete(jobId);
    });
  });
}

async function processMediaJob(jobId: string): Promise<void> {
  const db = getDb();
  const job = db
    .prepare(
      `SELECT j.*, ms.file_path, ms.filename, e.series_id, e.id AS ep_id, e.title AS ep_title
       FROM media_jobs j
       LEFT JOIN media_sources ms ON ms.id = j.source_id
       JOIN episodes e ON e.id = j.episode_id
       WHERE j.id = ?`
    )
    .get(jobId) as Record<string, unknown> | undefined;

  if (!job || !job.file_path) {
    updateJob(jobId, {
      stage: 'validate',
      status: 'failed',
      error_json: JSON.stringify({
        code: 'ERR_SOURCE_MISSING',
        stage: 'validate',
        message: 'No uploaded source media file attached to this job.',
        retryable: false,
      }),
      log_summary: 'Cannot process job without source media.',
    });
    return;
  }

  const sourcePath = safeResolveInside(UPLOADS_ROOT, path.basename(String(job.file_path)));
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    updateJob(jobId, {
      stage: 'validate',
      status: 'failed',
      error_json: JSON.stringify({
        code: 'ERR_FILE_NOT_FOUND',
        stage: 'validate',
        message: 'Source media file missing from upload storage.',
        retryable: false,
      }),
      log_summary: 'Source path missing on disk.',
    });
    return;
  }

  try {
    // 1. INSPECT
    updateJob(jobId, {
      stage: 'inspect',
      status: 'running',
      progress_pct: 15,
      error_json: null,
      log_summary: 'Running ffprobe inspection on uploaded master...',
    });

    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      sourcePath,
    ]);
    const probe = JSON.parse(stdout) as {
      format?: { duration?: string; size?: string };
      streams?: Array<{ codec_type: string; codec_name: string; width?: number; height?: number }>;
    };

    const videoStream = probe.streams?.find((s) => s.codec_type === 'video');
    const audioStream = probe.streams?.find((s) => s.codec_type === 'audio');
    const durationSec = Math.max(1, Math.round(Number(probe.format?.duration ?? 0)));

    if (job.source_id) {
      db.prepare(
        `UPDATE media_sources SET width = ?, height = ?, duration_sec = ?, codec_video = ?, codec_audio = ? WHERE id = ?`
      ).run(
        videoStream?.width ?? null,
        videoStream?.height ?? null,
        durationSec,
        videoStream?.codec_name ?? null,
        audioStream?.codec_name ?? null,
        job.source_id
      );
    }

    // 2. VALIDATE
    updateJob(jobId, {
      stage: 'validate',
      progress_pct: 30,
      log_summary: `Inspected ${videoStream?.width ?? 0}x${videoStream?.height ?? 0} (${videoStream?.codec_name ?? 'none'}), audio=${audioStream?.codec_name ?? 'missing'}.`,
    });

    if (!videoStream || !videoStream.width || !videoStream.height) {
      updateJob(jobId, {
        stage: 'validate',
        status: 'failed',
        progress_pct: 30,
        error_json: JSON.stringify({
          code: 'ERR_VIDEO_STREAM_MISSING',
          stage: 'validate',
          message: 'ffprobe found no valid video stream in uploaded file.',
          retryable: false,
        }),
        log_summary: 'Validation failed: missing video stream.',
      });
      return;
    }

    if (!audioStream) {
      updateJob(jobId, {
        stage: 'validate',
        status: 'failed',
        progress_pct: 35,
        error_json: JSON.stringify({
          code: 'ERR_AUDIO_STREAM_MISSING',
          stage: 'validate',
          message: 'ffprobe found video stream without an audio track. Mux stereo audio or attach an audio track before retrying.',
          retryable: true,
        }),
        log_summary: 'Validation failed: no audio stream detected.',
      });
      return;
    }

    // 3. TRANSCODE (no upscaling!)
    const clipSlug = `ep-${String(job.ep_id).replace(/[^a-zA-Z0-9_-]/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
    const outDir = safeResolveInside(HLS_ROOT, clipSlug);
    if (!outDir) throw new Error('Invalid HLS output directory');
    fs.mkdirSync(outDir, { recursive: true });

    const srcHeight = videoStream.height;
    const renditionsToBuild: Array<{ label: string; folder: string; width: number; height: number; bv: string; bw: number }> = [];
    if (srcHeight >= 680) {
      renditionsToBuild.push({ label: '720p HD', folder: 'v720', width: 1280, height: 720, bv: '1800k', bw: 1950000 });
    }
    const lowHeight = Math.min(360, srcHeight % 2 === 0 ? srcHeight : srcHeight - 1);
    const lowWidth = Math.max(320, Math.round((lowHeight * 16) / 9 / 2) * 2);
    renditionsToBuild.push({
      label: `${lowHeight}p SD`,
      folder: `v${lowHeight}`,
      width: lowWidth,
      height: lowHeight,
      bv: '650k',
      bw: 780000,
    });

    updateJob(jobId, {
      stage: 'transcode',
      progress_pct: 55,
      log_summary: `Transcoding ${renditionsToBuild.map((r) => r.label).join(' + ')} (no upscaling above ${srcHeight}p)...`,
    });

    for (const r of renditionsToBuild) {
      const rDir = path.join(outDir, r.folder);
      fs.mkdirSync(rDir, { recursive: true });
      await runSpawned(jobId, 'ffmpeg', [
        '-y', '-i', sourcePath,
        '-vf', `scale=${r.width}:${r.height}`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
        '-b:v', r.bv, '-g', '48', '-keyint_min', '48', '-sc_threshold', '0',
        '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
        '-hls_time', '4', '-hls_playlist_type', 'vod',
        '-hls_segment_filename', path.join(rDir, 'seg_%03d.ts'),
        path.join(rDir, 'index.m3u8'),
      ]);
    }

    // 4. PACKAGE (Master playlist + poster thumbnail + VTT captions)
    updateJob(jobId, {
      stage: 'package',
      progress_pct: 80,
      log_summary: 'Packaging HLS master playlist, poster thumbnail, and WebVTT captions...',
    });

    const masterLines = ['#EXTM3U', '#EXT-X-VERSION:4'];
    for (const r of renditionsToBuild) {
      masterLines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${r.bw},RESOLUTION=${r.width}x${r.height},CODECS="avc1.4d401f,mp4a.40.2"`);
      masterLines.push(`${r.folder}/index.m3u8`);
    }
    fs.writeFileSync(path.join(outDir, 'master.m3u8'), masterLines.join('\n') + '\n', 'utf8');

    await runSpawned(jobId, 'ffmpeg', [
      '-y', '-ss', '1', '-i', sourcePath,
      '-vframes', '1', '-vf', 'scale=480:270',
      path.join(outDir, 'thumb.jpg'),
    ]);

    fs.mkdirSync(CAPTIONS_ROOT, { recursive: true });
    const vttFile = path.join(CAPTIONS_ROOT, `${clipSlug}.vtt`);
    if (!fs.existsSync(vttFile)) {
      fs.writeFileSync(
        vttFile,
        `WEBVTT\n\n1\n00:00:00.200 --> 00:00:05.000\n[${String(job.ep_title)} — Studio uploaded broadcast master]\n`,
        'utf8'
      );
    }

    // 5. VERIFY
    updateJob(jobId, {
      stage: 'verify',
      progress_pct: 92,
      log_summary: 'Verifying HLS master playlist and segment integrity before atomic publish...',
    });

    for (const r of renditionsToBuild) {
      const playlistPath = path.join(outDir, r.folder, 'index.m3u8');
      const segFiles = fs.readdirSync(path.join(outDir, r.folder)).filter((f) => f.endsWith('.ts'));
      if (!fs.existsSync(playlistPath) || segFiles.length === 0) {
        throw new Error(`Verification failed: rendition ${r.label} missing HLS segments.`);
      }
    }

    // 6. ATOMIC PUBLISH-READY UPDATE
    const tx = db.transaction(() => {
      db.prepare('DELETE FROM streaming_renditions WHERE episode_id = ?').run(job.ep_id);
      for (const r of renditionsToBuild) {
        db.prepare(
          `INSERT INTO streaming_renditions (id, episode_id, label, width, height, bandwidth_bps, playlist_path)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `ren-${job.ep_id}-${r.folder}`,
          job.ep_id,
          r.label,
          r.width,
          r.height,
          r.bw,
          `/media/hls/${clipSlug}/${r.folder}/index.m3u8`
        );
      }

      const existingCap = db.prepare('SELECT id FROM captions WHERE episode_id = ? LIMIT 1').get(job.ep_id);
      if (!existingCap) {
        db.prepare(
          `INSERT INTO captions (id, episode_id, language, label, kind, vtt_path) VALUES (?, ?, ?, ?, ?, ?)`
        ).run(`cap-${job.ep_id}-en`, job.ep_id, 'en', 'English [CC]', 'subtitles', `/media/captions/${clipSlug}.vtt`);
      }

      const existingAud = db.prepare('SELECT id FROM audio_tracks WHERE episode_id = ? LIMIT 1').get(job.ep_id);
      if (!existingAud) {
        db.prepare(
          `INSERT INTO audio_tracks (id, episode_id, language, label, is_audio_description, is_default) VALUES (?, ?, ?, ?, ?, ?)`
        ).run(`aud-${job.ep_id}-en`, job.ep_id, 'en', 'English Stereo', 0, 1);
      }

      db.prepare(
        `UPDATE episodes SET duration_seconds = ?, display_duration_minutes = ?, clip_slug = ?, hls_manifest_path = ?, status = 'published' WHERE id = ?`
      ).run(
        durationSec,
        Math.max(1, Math.round(durationSec / 60)),
        clipSlug,
        `/media/hls/${clipSlug}/master.m3u8`,
        job.ep_id
      );

      db.prepare(
        `UPDATE media_jobs SET stage = 'published', status = 'completed', progress_pct = 100, error_json = NULL, log_summary = ?, updated_at = ? WHERE id = ?`
      ).run(
        `Published atomically: ${renditionsToBuild.map((r) => r.label).join(' + ')} (${durationSec}s).`,
        new Date().toISOString(),
        jobId
      );
    });
    tx();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown pipeline error';
    if (msg === 'JOB_CANCELLED') return;
    updateJob(jobId, {
      stage: 'failed',
      status: 'failed',
      error_json: JSON.stringify({
        code: 'ERR_TRANSCODE_FAILED',
        stage: 'transcode',
        message: msg,
        retryable: true,
      }),
      log_summary: `Pipeline failed: ${msg}`,
    });
  }
}
