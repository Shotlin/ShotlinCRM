import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { messages } from '@/server/db/schema';
import { verifySameOrigin } from '@/server/http/security';
import { publishChange } from '@/server/realtime';

export const runtime = 'nodejs';

// Takes a message out of the CRM's chat view. WhatsApp has no unsend for businesses, so the
// customer keeps it on their phone; the row also stays so the agent knows what was said.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ messageId: string }> }) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { messageId } = await params;
  const [removed] = await db
    .update(messages)
    .set({ hiddenAt: new Date() })
    // A message still waiting to go out would be sent anyway, so it cannot be removed yet.
    .where(and(eq(messages.id, messageId), eq(messages.workspaceId, context.workspaceId), isNull(messages.hiddenAt), ne(messages.state, 'queued')))
    .returning({ leadId: messages.leadId });
  if (!removed) return NextResponse.json({ error: 'This message cannot be deleted right now' }, { status: 409 });
  await publishChange(context.workspaceId, 'messages.status', removed.leadId);
  return NextResponse.json({ ok: true });
}
