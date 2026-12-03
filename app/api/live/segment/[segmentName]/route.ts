import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { safeResolveInside } from '@/lib/security';

const LIVE_DIR = path.resolve(process.cwd(), '.data', 'hls', 'live-demo');

export async function GET(_req: NextRequest, context: { params: Promise<{ segmentName: string }> }) {
  const { segmentName } = await context.params;
  if (!/^seg_\d+\.ts$/.test(segmentName)) {
    return NextResponse.json({ error: 'Invalid segment name' }, { status: 400 });
  }
  const resolved = safeResolveInside(LIVE_DIR, segmentName);
  if (!resolved || !fs.existsSync(resolved)) {
    return NextResponse.json({ error: 'Segment not found' }, { status: 404 });
  }
  const data = fs.readFileSync(resolved);
  return new NextResponse(data, {
    status: 200,
    headers: {
      'Content-Type': 'video/mp2t',
      'Cache-Control': 'no-store',
    },
  });
}
