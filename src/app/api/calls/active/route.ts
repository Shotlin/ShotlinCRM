import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { listRingingCalls } from '@/server/services/calls';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Calls ringing right now, with the audio offer the browser needs to answer them.
export async function GET() {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ calls: await listRingingCalls(context.workspaceId) }, { headers: { 'Cache-Control': 'no-store' } });
}
