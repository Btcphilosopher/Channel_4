import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession, isAdminConfigured } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const cfg = isAdminConfigured();
  const session = await getAdminSession(req);
  return NextResponse.json({
    configured: cfg.configured,
    viaEnv: cfg.viaEnv,
    authenticated: Boolean(session),
    adminEmail: session?.email ?? cfg.adminEmail,
  });
}
