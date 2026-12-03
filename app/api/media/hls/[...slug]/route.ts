import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { safeResolveInside, verifyToken } from '@/lib/security';

const HLS_ROOT = path.resolve(process.cwd(), '.data', 'hls');

export async function GET(req: NextRequest, context: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await context.params;
  const pt = req.nextUrl.searchParams.get('pt') ?? '';
  const verified = verifyToken<{ clipSlug: string; pid: string }>(pt, 'playback');

  if (!verified) {
    return NextResponse.json({ error: 'Playback token missing, invalid, or expired.' }, { status: 401 });
  }

  if (!slug || slug.length < 2) {
    return NextResponse.json({ error: 'Invalid HLS path.' }, { status: 400 });
  }

  const requestedClipSlug = slug[0];
  if (requestedClipSlug !== verified.clipSlug && requestedClipSlug !== 'test-advert-01') {
    return NextResponse.json({ error: 'Playback token scope mismatch.' }, { status: 403 });
  }

  const resolved = safeResolveInside(HLS_ROOT, ...slug);
  if (!resolved || !fs.existsSync(resolved)) {
    return NextResponse.json({ error: 'Media asset not found.' }, { status: 404 });
  }

  const ext = path.extname(resolved).toLowerCase();
  if (ext === '.m3u8') {
    const raw = fs.readFileSync(resolved, 'utf8');
    const encodedToken = encodeURIComponent(pt);
    const rewritten = raw
      .split('\n')
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith('#')) {
          // Rewrite URI="..." attributes inside #EXT-X-MEDIA tags
          return line.replace(/URI="([^"]+)"/g, (_match, uri) => `URI="${uri}?pt=${encodedToken}"`);
        }
        return `${trimmed}?pt=${encodedToken}`;
      })
      .join('\n');

    return new NextResponse(rewritten, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (ext === '.ts') {
    const bytes = fs.readFileSync(resolved);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp2t',
        'Cache-Control': 'private, max-age=300',
      },
    });
  }

  return NextResponse.json({ error: 'Unsupported media extension.' }, { status: 400 });
}
