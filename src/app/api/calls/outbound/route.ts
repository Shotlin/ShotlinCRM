import {suppressed} from '@/server/agent/restrictions';
import { requireOpen } from '@/server/services/messages/window-policy';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { conversations, leads } from '@/server/db/schema';
import { verifySameOrigin } from '@/server/http/security';
import { CloudSendError, cloudCallPermission, cloudRequestCallPermission, cloudStartCall } from '@/server/integrations/whatsapp/send';
import { recordOutboundCall } from '@/server/services/calls';
import { isWindowOpen } from '@/server/services/conversations/window';

export const runtime = 'nodejs';

const schema = z.object({
  leadId: z.string().min(1).max(200),
  mode: z.enum(['check', 'request', 'start']),
  sdp: z.string().max(20_000).optional(),
});

// Call a customer from the CRM: check permission, ask for it, or start the call.
export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const { leadId, mode, sdp } = parsed.data;

  const [lead] = await db
    .select({ id: leads.id, name: leads.name, phone: leads.phone,tags:leads.tags })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.workspaceId, context.workspaceId)))
    .limit(1);
  if(lead && suppressed(lead))return NextResponse.json({error:'Contact restricted'},{status:403});
  const phone = lead?.phone.replace(/\D/g, '') ?? '';
  if (!lead || phone.length < 7) return NextResponse.json({ error: 'This contact has no valid phone number' }, { status: 400 });

  try {
    if (mode === 'check') {
      const [conversation] = await db
        .select({ lastInboundAt: conversations.lastInboundAt })
        .from(conversations)
        .where(and(eq(conversations.workspaceId, context.workspaceId), eq(conversations.leadId, leadId)))
        .limit(1);
      return NextResponse.json({
        canCall: await cloudCallPermission(phone),
        windowOpen: isWindowOpen(conversation?.lastInboundAt),
      });
    }
    if (mode === 'request') {
      const [conversation] = await db
        .select({ lastInboundAt: conversations.lastInboundAt })
        .from(conversations)
        .where(and(eq(conversations.workspaceId, context.workspaceId), eq(conversations.leadId, leadId)))
        .limit(1);
      if (!isWindowOpen(conversation?.lastInboundAt)) {
        return NextResponse.json({ error: 'The 24-hour chat window is closed. Wait for their next reply.' }, { status: 409 });
      }
      await requireOpen(context.workspaceId,leadId);
      await cloudRequestCallPermission(phone, 'Shotlin would like to call you on WhatsApp to discuss your requirement. May we call you?');
      return NextResponse.json({ ok: true });
    }
    if (!sdp) return NextResponse.json({ error: 'The audio offer is missing' }, { status: 400 });
    const callId = await cloudStartCall(phone, sdp);
    await recordOutboundCall(context.workspaceId, { id: callId, leadId, phone: lead.phone, name: lead.name });
    return NextResponse.json({ callId });
  } catch (error) {
    const message = error instanceof CloudSendError || error instanceof Error ? error.message : 'The call could not be started';
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
