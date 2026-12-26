import { NextResponse, type NextRequest } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { report } from '@/server/costing/report';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const range = request.nextUrl.searchParams.get('range') ?? '30d';
  if (range !== 'today' && range !== '7d' && range !== '30d' && range !== 'month') {
    return NextResponse.json({ error: 'Invalid period' }, { status: 400 });
  }
  return NextResponse.json(await report(context.workspaceId, range), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
