import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { verifySameOrigin } from '@/server/http/security';
import { setChatLabel } from '@/server/services/conversations/labels';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ leadId: string }> },
) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { leadId } = await params;
  const body = (await request.json().catch(() => null)) as { labelId?: unknown; on?: unknown } | null;
  if (typeof body?.labelId !== 'string' || typeof body.on !== 'boolean') {
    return NextResponse.json({ error: 'labelId and on are required.' }, { status: 400 });
  }
  const ok = await setChatLabel(context.workspaceId, leadId, body.labelId, body.on);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Chat or label not found.' }, { status: 404 });
}
