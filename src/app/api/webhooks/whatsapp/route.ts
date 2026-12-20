import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { and, eq, gte, lte } from 'drizzle-orm';
import { db } from '@/server/db/client';
import { leads, messages, whatsappConnections } from '@/server/db/schema';
import { verifyMetaSignature } from '@/server/integrations/meta/signature';
import { parseCloudCallStatuses, parseCloudCalls, parseCloudStatuses, parseCloudWebhook, type CloudInbound, type CloudWebhook } from '@/server/integrations/whatsapp/cloud';
import { saveCloudMedia } from '@/server/integrations/whatsapp/media';
import { ingestInboundMessage } from '@/server/services/conversations/ingest';
import { shouldUpgrade } from '@/server/services/conversations/status';
import { notifyWorkspace } from '@/server/services/push';
import { applyCallStatus, getCall, recordCallEnded, recordIncomingCall, storeCallAnswer } from '@/server/services/calls';
import { publishChange } from '@/server/realtime';
import { queueAgentJob } from '@/server/queues';
import { offerCallToAgent } from '@/server/voice/channel';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const same = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

// Meta calls this once to check the address and the shared verify token.
export async function GET(request: NextRequest) {
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const params = request.nextUrl.searchParams;
  const token = params.get('hub.verify_token');
  const challenge = params.get('hub.challenge');
  if (!expected || params.get('hub.mode') !== 'subscribe' || !token || !challenge) {
    return new NextResponse('Invalid verification request', { status: 400 });
  }
  if (!same(token, expected)) return new NextResponse('Forbidden', { status: 403 });
  return new NextResponse(challenge, { status: 200, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
}

// While the linked phone and the official API both run, the same customer message arrives twice
// with different ids. Skip the API copy when the linked-device copy is already stored.
async function alreadyStoredByLinkedDevice(workspaceId: string, item: CloudInbound) {
  const { envelope } = item;
  const near = 3 * 60_000;
  const rows = await db
    .select({ id: messages.id, providerMessageId: messages.providerMessageId, body: messages.body })
    .from(messages)
    .innerJoin(leads, eq(leads.id, messages.leadId))
    .where(
      and(
        eq(messages.workspaceId, workspaceId),
        eq(leads.phone, `+${envelope.phone}`),
        eq(messages.direction, 'inbound'),
        eq(messages.kind, envelope.kind),
        gte(messages.sentAt, new Date(envelope.sentAt.getTime() - near)),
        lte(messages.sentAt, new Date(envelope.sentAt.getTime() + near)),
      ),
    );
  return rows.some(
    (row) => !row.providerMessageId?.startsWith('wamid.') && (envelope.kind === 'text' ? row.body === envelope.body : true),
  );
}

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!verifyMetaSignature(raw, request.headers.get('x-hub-signature-256'), process.env.META_APP_SECRET)) {
    console.warn('[whatsapp-webhook] rejected: bad or missing signature');
    return new NextResponse('Invalid signature', { status: 401 });
  }
  let payload: CloudWebhook;
  try {
    payload = JSON.parse(raw) as CloudWebhook;
  } catch {
    return new NextResponse('Invalid JSON', { status: 400 });
  }
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!phoneNumberId) return new NextResponse('WhatsApp API is not configured', { status: 503 });

  const [connection] = await db.select({ workspaceId: whatsappConnections.workspaceId }).from(whatsappConnections).limit(1);
  if (!connection) return new NextResponse('No workspace', { status: 503 });

  const items = parseCloudWebhook(payload, phoneNumberId);
  let stored = 0;
  for (const item of items) {
    if (await alreadyStoredByLinkedDevice(connection.workspaceId, item)) continue;
    const kinds = (process.env.WHATSAPP_MEDIA_KINDS ?? 'document,image,audio,video').split(',').map((kind) => kind.trim());
    let media;
    if (item.mediaId && kinds.includes(item.envelope.kind)) {
      media = await saveCloudMedia(connection.workspaceId, item.mediaId, item.filename).catch((error) => {
        console.warn('[whatsapp-webhook] file download failed', error instanceof Error ? error.message : error);
        return null;
      });
    }
    const result = await ingestInboundMessage({
      ...item.envelope,
      workspaceId: connection.workspaceId,
      body: item.envelope.body || (item.envelope.kind === 'text' ? '' : `[${item.envelope.kind}]`),
      media: media ?? undefined,
    });
    if (!result.duplicate) {
      stored += 1;
      // The agent answers from its own queue; Meta must not wait for it.
      if (result.leadId && result.messageId) {
        await queueAgentJob(connection.workspaceId, result.leadId, result.messageId, item.envelope.kind === 'audio' ? item.mediaId : undefined)
          .catch((error) => console.warn('[agent] could not queue', error instanceof Error ? error.message : error));
      }
      // Tell the phone, even when the app is closed.
      const [lead] = result.leadId
        ? await db.select({ name: leads.name }).from(leads).where(eq(leads.id, result.leadId)).limit(1)
        : [];
      const who = lead?.name && !/^\+?[\d\s()-]+$/.test(lead.name) ? lead.name : item.envelope.pushName || `+${item.envelope.phone}`;
      const preview = item.envelope.kind === 'text' ? item.envelope.body : `Sent a ${item.envelope.kind}`;
      void notifyWorkspace(connection.workspaceId, {
        title: who,
        body: preview.slice(0, 140),
        url: '/inbox',
        tag: `chat-${item.envelope.phone}`,
      });
    }
  }
  // Ticks for messages the CRM sent: they only ever move forward (sent, delivered, read).
  let ticks = 0;
  for (const status of parseCloudStatuses(payload, phoneNumberId)) {
    const [row] = await db
      .select({ id: messages.id, state: messages.state })
      .from(messages)
      .where(and(eq(messages.workspaceId, connection.workspaceId), eq(messages.providerMessageId, status.id), eq(messages.direction, 'outbound')))
      .limit(1);
    if (!row) continue;
    const ok = status.state === 'failed' ? row.state === 'sent' || row.state === 'queued' : shouldUpgrade(row.state, status.state);
    if (!ok) continue;
    await db
      .update(messages)
      .set({ state: status.state, ...(status.error ? { failureReason: status.error } : {}) })
      .where(eq(messages.id, row.id));
    ticks += 1;
  }
  if (ticks) await publishChange(connection.workspaceId, 'messages.status');

  // Calls: someone is ringing, or a call ended (answered or missed).
  let calls = 0;
  for (const call of parseCloudCalls(payload, phoneNumberId)) {
    if (call.event === 'connect' && call.businessInitiated) {
      if (call.sdpAnswer) await storeCallAnswer(connection.workspaceId, call.id, call.sdpAnswer);
    } else if (call.event === 'connect') {
      await recordIncomingCall(connection.workspaceId, { id: call.id, phone: call.phone, name: call.name, sdpOffer: call.sdpOffer, startedAt: call.timestamp });
      // The AI calling agent may take it; if it does, the call stops ringing in the CRM.
      await offerCallToAgent({ workspaceId: connection.workspaceId, callId: call.id, phone: call.phone, name: call.name, sdpOffer: call.sdpOffer })
        .catch((error) => console.warn('[voice] could not offer call', error instanceof Error ? error.message : error));
      void notifyWorkspace(connection.workspaceId, {
        title: `Incoming WhatsApp call`,
        body: `${call.name || `+${call.phone}`} is calling. Open the app to answer.`,
        url: '/inbox',
        tag: `call-${call.id}`,
        kind: 'call',
      });
    } else {
      await recordCallEnded(connection.workspaceId, { id: call.id, endedAt: call.endTime, duration: call.duration });
      const finished = await getCall(connection.workspaceId, call.id);
      if (finished?.status === 'missed') {
        void notifyWorkspace(connection.workspaceId, {
          title: 'Missed WhatsApp call',
          body: `${finished.name || finished.phone} called you but you could not answer.`,
          url: '/',
          tag: `call-${call.id}`,
        });
      }
    }
    calls += 1;
  }
  for (const status of parseCloudCallStatuses(payload, phoneNumberId)) {
    await applyCallStatus(connection.workspaceId, status.id, status.status);
    calls += 1;
  }
  if (calls) console.warn(`[whatsapp-webhook] ${calls} call events handled`);
  console.warn(`[whatsapp-webhook] ${items.length} messages received, ${stored} stored, ${ticks} ticks updated`);
  return NextResponse.json({ ok: true, received: items.length, stored, ticks });
}
