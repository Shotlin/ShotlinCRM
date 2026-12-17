import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { leads, whatsappCalls } from '../../db/schema';
import { publishChange } from '../../realtime';

const digits = (value: string) => value.replace(/\D/g, '');

// A call that nobody answered within this long is over, whatever Meta's late "terminate" says.
export const RING_SECONDS = 75;

export async function recordIncomingCall(
  workspaceId: string,
  call: { id: string; phone: string; name: string; sdpOffer?: string; startedAt: Date },
) {
  const wanted = digits(call.phone);
  const candidates = wanted
    ? await db.select({ id: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(eq(leads.workspaceId, workspaceId))
    : [];
  const lead = candidates.find((item) => digits(item.phone) === wanted);
  await db
    .insert(whatsappCalls)
    .values({
      id: call.id,
      workspaceId,
      leadId: lead?.id ?? null,
      phone: call.phone,
      name: lead?.name && !/^\+?[\d\s()-]+$/.test(lead.name) ? lead.name : call.name || lead?.name || '',
      direction: 'inbound',
      status: 'ringing',
      sdpOffer: call.sdpOffer ?? null,
      startedAt: call.startedAt,
    })
    .onConflictDoNothing();
  await publishChange(workspaceId, 'call.incoming', call.id);
}

export async function recordCallEnded(
  workspaceId: string,
  call: { id: string; endedAt?: Date; duration?: number },
) {
  const [row] = await db
    .select()
    .from(whatsappCalls)
    .where(and(eq(whatsappCalls.id, call.id), eq(whatsappCalls.workspaceId, workspaceId)))
    .limit(1);
  if (!row) return;
  const outbound = row.direction === 'outbound';
  const status = row.answeredAt
    ? 'completed'
    : row.status === 'declined'
      ? 'declined'
      : outbound
        ? 'no_answer'
        : 'missed';
  await db
    .update(whatsappCalls)
    .set({
      status,
      endedAt: call.endedAt ?? new Date(),
      durationSeconds: call.duration ?? (row.answeredAt ? Math.round((Date.now() - row.answeredAt.getTime()) / 1000) : 0),
      sdpOffer: null,
      // A missed call stays "unseen" until someone opens the call list.
      seen: status !== 'missed' || outbound,
    })
    .where(eq(whatsappCalls.id, row.id));
  await publishChange(workspaceId, 'call.ended', row.id);
}

export async function markCall(workspaceId: string, callId: string, patch: Partial<typeof whatsappCalls.$inferInsert>) {
  await db.update(whatsappCalls).set(patch).where(and(eq(whatsappCalls.id, callId), eq(whatsappCalls.workspaceId, workspaceId)));
}

export async function getCall(workspaceId: string, callId: string) {
  const [row] = await db
    .select()
    .from(whatsappCalls)
    .where(and(eq(whatsappCalls.id, callId), eq(whatsappCalls.workspaceId, workspaceId)))
    .limit(1);
  return row;
}

export async function listRingingCalls(workspaceId: string) {
  const since = new Date(Date.now() - RING_SECONDS * 1000);
  return db
    .select({
      id: whatsappCalls.id,
      leadId: whatsappCalls.leadId,
      name: whatsappCalls.name,
      phone: whatsappCalls.phone,
      sdpOffer: whatsappCalls.sdpOffer,
      startedAt: whatsappCalls.startedAt,
    })
    .from(whatsappCalls)
    .where(
      and(
        eq(whatsappCalls.workspaceId, workspaceId),
        eq(whatsappCalls.status, 'ringing'),
        eq(whatsappCalls.direction, 'inbound'),
        isNull(whatsappCalls.endedAt),
        gt(whatsappCalls.startedAt, since),
      ),
    )
    .orderBy(desc(whatsappCalls.startedAt));
}

export async function listRecentCalls(workspaceId: string, limit = 30) {
  const calls = await db
    .select({
      id: whatsappCalls.id,
      leadId: whatsappCalls.leadId,
      name: whatsappCalls.name,
      phone: whatsappCalls.phone,
      direction: whatsappCalls.direction,
      status: whatsappCalls.status,
      startedAt: whatsappCalls.startedAt,
      durationSeconds: whatsappCalls.durationSeconds,
      seen: whatsappCalls.seen,
    })
    .from(whatsappCalls)
    .where(eq(whatsappCalls.workspaceId, workspaceId))
    .orderBy(desc(whatsappCalls.startedAt))
    .limit(limit);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(whatsappCalls)
    .where(and(eq(whatsappCalls.workspaceId, workspaceId), eq(whatsappCalls.status, 'missed'), eq(whatsappCalls.seen, false)));
  return { calls, missedUnseen: count };
}

export async function markMissedSeen(workspaceId: string) {
  await db
    .update(whatsappCalls)
    .set({ seen: true })
    .where(and(eq(whatsappCalls.workspaceId, workspaceId), eq(whatsappCalls.status, 'missed')));
}

export async function recordOutboundCall(
  workspaceId: string,
  call: { id: string; leadId: string; phone: string; name: string },
) {
  await db
    .insert(whatsappCalls)
    .values({ id: call.id, workspaceId, leadId: call.leadId, phone: call.phone, name: call.name, direction: 'outbound', status: 'ringing', seen: true })
    .onConflictDoNothing();
}

// The customer's side of the audio connection for a call the business placed.
export async function storeCallAnswer(workspaceId: string, callId: string, sdpAnswer: string) {
  await markCall(workspaceId, callId, { sdpOffer: sdpAnswer });
  await publishChange(workspaceId, 'call.answer', callId);
}

export async function applyCallStatus(workspaceId: string, callId: string, status: 'RINGING' | 'ACCEPTED' | 'REJECTED') {
  if (status === 'ACCEPTED') await markCall(workspaceId, callId, { status: 'answered', answeredAt: new Date() });
  if (status === 'REJECTED') await markCall(workspaceId, callId, { status: 'declined' });
  await publishChange(workspaceId, 'call.status', callId);
}
