import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { listRecentCalls } from '@/server/services/calls';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json(await listRecentCalls(context.workspaceId), { headers: { 'Cache-Control': 'no-store' } });
}
