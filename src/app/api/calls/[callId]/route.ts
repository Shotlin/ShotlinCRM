import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthContext } from '@/server/auth/config';
import { verifySameOrigin } from '@/server/http/security';
import { cloudCallAction } from '@/server/integrations/whatsapp/send';
import { getCall, markCall } from '@/server/services/calls';

export const runtime = 'nodejs';

const schema = z.object({
  action: z.enum(['preaccept', 'accept', 'reject', 'terminate']),
  sdp: z.string().max(20_000).optional(),
});

// Answer, decline or end a WhatsApp call. The browser creates the audio connection; Meta needs its answer.
// Progress of one call: its status and, for a call the business placed, the customer's audio answer.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ callId: string }> }) {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { callId } = await params;
  const call = await getCall(context.workspaceId, callId);
  if (!call) return NextResponse.json({ error: 'Call not found' }, { status: 404 });
  return NextResponse.json(
    { status: call.status, direction: call.direction, sdp: call.direction === 'outbound' ? call.sdpOffer : null, ended: Boolean(call.endedAt) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ callId: string }> }) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { callId } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid call action' }, { status: 400 });
  const call = await getCall(context.workspaceId, callId);
  if (!call) return NextResponse.json({ error: 'Call not found' }, { status: 404 });
  const { action, sdp } = parsed.data;
  try {
    if (action === 'preaccept') {
      if (!sdp) return NextResponse.json({ error: 'The audio answer is missing' }, { status: 400 });
      await cloudCallAction(callId, 'pre_accept', sdp);
    } else if (action === 'accept') {
      if (!sdp) return NextResponse.json({ error: 'The audio answer is missing' }, { status: 400 });
      await cloudCallAction(callId, 'accept', sdp);
      await markCall(context.workspaceId, callId, { status: 'answered', answeredAt: new Date(), seen: true });
    } else if (action === 'reject') {
      await cloudCallAction(callId, 'reject');
      await markCall(context.workspaceId, callId, { status: 'declined', seen: true });
    } else {
      await cloudCallAction(callId, 'terminate');
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'The call action failed' }, { status: 409 });
  }
}
