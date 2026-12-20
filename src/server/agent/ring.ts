import { desc, eq, sql } from 'drizzle-orm';
import { RTCPeerConnection, useOPUS as opusCodec } from 'werift';
import { db } from '../db/client';
import { whatsappCalls } from '../db/schema';
import { cloudCallAction, cloudCallPermission, cloudStartCall } from '../integrations/whatsapp/send';
import { recordOutboundCall } from '../services/calls';
import { MISSED_LIMIT, missedStreak } from './missed';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One WhatsApp ring. It only has to make the phone ring, so no sound is played; the call is cut as soon
// as it is picked up. Returns true when it was answered.
async function ringOnce(workspaceId: string, founder: { leadId: string; name: string; phone: string }) {
  const peer = new RTCPeerConnection({ codecs: { audio: [opusCodec()] } });
  try {
    peer.addTransceiver('audio', { direction: 'sendrecv' });
    await peer.setLocalDescription(await peer.createOffer());
    await wait(1_500);
    const callId = await cloudStartCall(founder.phone, peer.localDescription?.sdp ?? '');
    await recordOutboundCall(workspaceId, { id: callId, leadId: founder.leadId, phone: founder.phone, name: founder.name });
    let answered = false;
    for (let second = 0; second < 45; second += 3) {
      await wait(3_000);
      const [call] = await db.select({ status: whatsappCalls.status, answeredAt: whatsappCalls.answeredAt }).from(whatsappCalls).where(eq(whatsappCalls.id, callId)).limit(1);
      answered = Boolean(call?.answeredAt);
      if (answered || call?.status === 'declined') break;
    }
    if (answered) await wait(2_000);
    await cloudCallAction(callId, 'terminate').catch(() => undefined);
    return answered;
  } finally {
    await peer.close();
  }
}

// Both founders' numbers are stored with and without "+", so compare digits only.
export const recentCalls = (phone: string) =>
  db.select({ direction: whatsappCalls.direction, answeredAt: whatsappCalls.answeredAt }).from(whatsappCalls)
    .where(sql`replace(${whatsappCalls.phone}, '+', '') = ${phone.replace(/\D/g, '')}`).orderBy(desc(whatsappCalls.startedAt)).limit(10);

// Rings up to three times, but never past three unanswered rings across meetings, leads and prices.
export async function ringFounder(workspaceId: string, founder: { leadId: string; name: string; phone: string }, attempts = 3) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (missedStreak(await recentCalls(founder.phone)) >= MISSED_LIMIT) return 'paused after missed calls';
    if (!(await cloudCallPermission(founder.phone).catch(() => false))) return 'no permission';
    if (await ringOnce(workspaceId, founder)) return 'answered';
    if (attempt < attempts) await wait(45_000);
  }
  return 'not answered';
}
