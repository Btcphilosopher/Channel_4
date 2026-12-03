import React from 'react';
import Link from 'next/link';
import { getAuthContext } from '@/lib/auth';
import { getBrandConfig } from '@/lib/catalogue';
import { getDb } from '@/lib/db';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';

export const dynamic = 'force-dynamic';

export default async function DocsPage() {
  const ctx = await getAuthContext();
  const db = getDb();
  const profiles = db
    .prepare('SELECT id, name, avatar_tone, maturity_limit FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(ctx.user.id) as Array<{ id: string; name: string; avatar_tone: string; maturity_limit: number }>;
  const brand = getBrandConfig();

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header brand={brand} activeProfile={ctx.profile} profiles={profiles} />

      <main className="flex-1 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="border-b border-[#414141] pb-5">
          <span className="inline-block bg-[#c59af2] px-3 py-1 font-display text-sm font-extrabold uppercase text-black">
            TECHNICAL ARCHITECTURE &amp; PROVENANCE
          </span>
          <h1 className="mt-3 font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-tight text-white">
            SYSTEM SPECIFICATION
          </h1>
          <p className="mt-2 text-sm text-[#bdbdbd] max-w-3xl">
            Transparent engineering breakdown distinguishing what executes live inside this AI Studio runtime versus the accompanying Docker Compose / Python FastAPI / PostgreSQL / MinIO S3 deployment stack.
          </p>
        </div>

        {/* Capability Matrix */}
        <section className="border border-[#414141] bg-[#151515] p-6 space-y-4">
          <h2 className="font-display text-2xl font-extrabold uppercase text-[#c8ff00]">
            Capability Status Matrix
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="border border-[#2a2a2a] bg-[#050505] p-4 space-y-2">
              <h3 className="font-display text-lg font-bold uppercase text-white">Implemented &amp; Live Now</h3>
              <ul className="list-disc pl-4 space-y-1 text-xs text-[#bdbdbd]">
                <li>Reference-matched Next.js 15 + Tailwind v4 UI with configurable brand identity.</li>
                <li>Real FFmpeg/ffprobe multi-rendition HLS streams (720p + 360p), dual audio tracks (Stereo + Audio Description), and WebVTT captions.</li>
                <li>Server-authorised HMAC-signed playback sessions protecting `.m3u8` playlists and `.ts` segments.</li>
                <li>Continuous UTC-aligned HLS Demo Broadcast channel with IANA timezone &amp; UK GMT/BST schedule rendering.</li>
                <li>Sequence-checked viewing progress separating resume position from accumulated watch time, plus profile isolation.</li>
                <li>Studio Admin with real `ffprobe`/`ffmpeg` upload pipeline, retryable/cancellable jobs, versioned revisions, and audit logs.</li>
              </ul>
            </div>
            <div className="border border-[#2a2a2a] bg-[#050505] p-4 space-y-2">
              <h3 className="font-display text-lg font-bold uppercase text-[#c59af2]">Simulated &amp; Companion Stack</h3>
              <ul className="list-disc pl-4 space-y-1 text-xs text-[#bdbdbd]">
                <li><strong>Simulated:</strong> Pre-roll Test Adverts, 4+ Subscription &amp; Idempotent Payment Sandbox, Sandbox Password Recovery code delivery.</li>
                <li><strong>Runtime Persistence:</strong> SQLite (`better-sqlite3` at `.data/stream4.db`) + local disk HLS storage runs live in AI Studio container (since Docker/PostgreSQL daemons are not running in the sandbox).</li>
                <li><strong>Companion Local Stack (`/backend` + `docker-compose.yml`):</strong> Complete Python FastAPI service, PostgreSQL SQL migrations (`001_initial.sql`), MinIO S3-compatible media worker, and setup instructions for full multi-container local deployment.</li>
                <li><strong>Deferred:</strong> Hardware DRM (Widevine/FairPlay), live RTMP ingest encoder, and real Stripe live card webhooks.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Media Provenance */}
        <section className="border border-[#414141] bg-[#151515] p-6 space-y-3">
          <h2 className="font-display text-2xl font-extrabold uppercase text-white">
            Media &amp; Artwork Provenance
          </h2>
          <p className="text-sm text-[#bdbdbd]">
            All programme titles, synopses, schedules, and brands are fictional. Programme artwork stills were generated for this independent prototype without third-party broadcast footage. Every playable HLS stream, audio tone, and WebVTT caption file was synthesised locally via <code className="text-white">ffmpeg</code> (<code className="text-white">libx264</code>, <code className="text-white">aac</code>, <code className="text-white">sine</code>) by <code className="text-white">scripts/generate_demo_media.py</code>.
          </p>
        </section>

        {/* Backup & Restoration */}
        <section className="border border-[#414141] bg-[#151515] p-6 space-y-3">
          <h2 className="font-display text-2xl font-extrabold uppercase text-white">
            Backup &amp; Restoration Procedures
          </h2>
          <pre className="bg-[#050505] border border-[#2a2a2a] p-4 font-mono-tabular text-xs text-[#bdbdbd] overflow-x-auto">
{`# Live Preview SQLite Backup (safe online snapshot)
sqlite3 .data/stream4.db ".backup '.data/stream4-backup.db'"
tar -czf media-backup.tar.gz public/media/

# Docker Compose PostgreSQL + MinIO Backup
docker compose exec postgres pg_dump -U stream4 stream4 > backup.sql
docker compose exec postgres psql -U stream4 stream4 < backup.sql`}
          </pre>
        </section>

        {/* API Surface */}
        <section className="border border-[#414141] bg-[#151515] p-6 space-y-3">
          <h2 className="font-display text-2xl font-extrabold uppercase text-white">
            Core REST API Endpoints
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono-tabular text-xs text-[#bdbdbd]">
            <div>GET  /api/home</div>
            <div>GET  /api/catalogue?q=&amp;genre=&amp;format=&amp;page=</div>
            <div>GET  /api/search/suggest?q=</div>
            <div>GET  /api/programmes/[slug]</div>
            <div>POST /api/playback/session</div>
            <div>GET  /api/media/hls/[...slug]?pt=...</div>
            <div>POST /api/playback/progress</div>
            <div>GET  /api/live &amp; /api/live/stream/[slug]/index.m3u8</div>
            <div>GET/POST /api/my4</div>
            <div>POST /api/profiles &amp; /api/profiles/switch</div>
            <div>POST /api/billing/checkout</div>
            <div>POST /api/admin/claim &amp; /api/admin/media/upload</div>
          </div>
          <div className="pt-2">
            <Link href="/" className="text-xs font-bold uppercase text-[#c8ff00] hover:underline">
              ← Return to Homepage
            </Link>
          </div>
        </section>
      </main>

      <Footer brand={brand} />
    </div>
  );
}
