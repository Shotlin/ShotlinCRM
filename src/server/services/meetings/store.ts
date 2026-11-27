import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { leads, meetingGuests, meetingRecordings, meetings } from '../../db/schema';
import { hashPassword, verifyPassword } from '../../auth/password';
import { guestAccess, inviteOpen } from './policy';
import { activeRecording, createRoom, endRoom, MeetingError, participantToken } from './realtimekit';

const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');

export const recordingPrefix = (meetingId: string) => `shotlin_${meetingId.replaceAll('-', '_')}`;

export async function createMeeting(workspaceId: string, leadId: string | undefined, title: string) {
  if (leadId) {
  const [lead] = await db.select({ id: leads.id }).from(leads)
    .where(and(eq(leads.workspaceId, workspaceId), eq(leads.id, leadId))).limit(1);
  if (!lead) throw new MeetingError('Contact not found.', 404);
  }
  const id = randomUUID();
  const password = randomBytes(12).toString('base64url');
  const passwordHash = await hashPassword(password);
  const providerId = await createRoom(title);
  const inviteExpiresAt = new Date(Date.now() + 24 * 60 * 60_000);
  try {
    await db.insert(meetings).values({ id, workspaceId, leadId, title, providerId, passwordHash, inviteExpiresAt });
  } catch (error) {
    await endRoom(providerId).catch(() => undefined);
    throw error;
  }
  return { id, password, inviteExpiresAt };
}

export function listMeetings(workspaceId: string, leadId?: string) {
  return db.select({
    id: meetings.id,
    title: meetings.title,
    state: meetings.state,
    createdAt: meetings.createdAt,
  }).from(meetings)
    .where(and(eq(meetings.workspaceId, workspaceId), leadId ? eq(meetings.leadId, leadId) : undefined))
    .orderBy(desc(meetings.createdAt)).limit(50);
}

export async function requestAdmission(meetingId: string, name: string, password: string) {
  const [room] = await db.select().from(meetings).where(eq(meetings.id, meetingId));
  if (!room || !inviteOpen(room)) throw new MeetingError('This meeting invite is unavailable.', 404);
  if (!(await verifyPassword(room.passwordHash, password))) throw new MeetingError('Incorrect meeting password.', 401);
  const secret = randomBytes(32).toString('base64url');
  await db.insert(meetingGuests).values({
    id: randomUUID(), meetingId, name, secretHash: hash(secret),
    expiresAt: new Date(Math.min(room.inviteExpiresAt.getTime(), Date.now() + 15 * 60_000)),
  });
  return secret;
}

export async function checkAdmission(meetingId: string, secret: string) {
  const secretHash = hash(secret);
  const [record] = await db.select({ room: meetings, guest: meetingGuests }).from(meetingGuests)
    .innerJoin(meetings, eq(meetings.id, meetingGuests.meetingId))
    .where(and(eq(meetings.id, meetingId), eq(meetingGuests.secretHash, secretHash)));
  if (!record) return { state: 'closed' as const };
  const access = guestAccess(record.room, record.guest, true);
  if (access !== 'issue') return { state: access };

  return db.transaction(async (tx) => {
    // Use the same lock order as host actions. Ending or revoking the meeting
    // and issuing a guest's token cannot pass each other.
    const [room] = await tx.select().from(meetings).where(eq(meetings.id, meetingId)).for('update');
    const [guest] = await tx.select().from(meetingGuests)
      .where(eq(meetingGuests.secretHash, secretHash)).for('update');
    if (!room || !guest) return { state: 'closed' as const };
    const current = guestAccess(room, guest, true);
    if (current !== 'issue') return { state: current };
    const recording = await activeRecording(room.providerId);
    if (recording?.status !== 'RECORDING') return { state: 'waiting' as const };
    if (!inviteOpen(room) || guest.expiresAt <= new Date()) return { state: 'closed' as const };
    const expiresAt = new Date(Math.min(room.inviteExpiresAt.getTime(), Date.now() + 4 * 60 * 60_000));
    const authToken = await participantToken(room.providerId, guest.name, 'guest', expiresAt);
    await tx.update(meetingGuests).set({ state: 'redeemed' }).where(eq(meetingGuests.secretHash, secretHash));
    return { state: 'admitted' as const, authToken };
  });
}

export async function requireMeeting(workspaceId: string, id: string) {
  const [room] = await db.select().from(meetings)
    .where(and(eq(meetings.id, id), eq(meetings.workspaceId, workspaceId)));
  if (!room) throw new MeetingError('Meeting not found.', 404);
  return room;
}

export async function getMeetingStatus(workspaceId: string, id: string) {
  const room = await requireMeeting(workspaceId, id);
  const [waiting, recordings] = await Promise.all([
    inviteOpen(room) ? db.select({ id: meetingGuests.id, name: meetingGuests.name }).from(meetingGuests)
      .where(and(eq(meetingGuests.meetingId, id), eq(meetingGuests.state, 'waiting'), gt(meetingGuests.expiresAt, new Date())))
      .orderBy(meetingGuests.createdAt) : [],
    db.select({ id: meetingRecordings.id, state: meetingRecordings.state, createdAt: meetingRecordings.createdAt })
      .from(meetingRecordings).where(eq(meetingRecordings.meetingId, id)).orderBy(desc(meetingRecordings.createdAt)),
  ]);
  return { id, title: room.title, state: room.state, leadId: room.leadId, inviteOpen: inviteOpen(room), waiting, recordings };
}

export async function decideGuest(workspaceId: string, id: string, guestId: string, admit: boolean) {
  await db.transaction(async (tx) => {
    const [room] = await tx.select().from(meetings)
      .where(and(eq(meetings.id, id), eq(meetings.workspaceId, workspaceId))).for('update');
    if (!room || !inviteOpen(room)) throw new MeetingError('The meeting invite is closed.', 409);
    if (admit && (await activeRecording(room.providerId))?.status !== 'RECORDING') {
      throw new MeetingError('Wait for the recording to start before admitting a guest.', 409);
    }
    const updated = await tx.update(meetingGuests).set({ state: admit ? 'admitted' : 'denied' })
      .where(and(eq(meetingGuests.id, guestId), eq(meetingGuests.meetingId, id),
        eq(meetingGuests.state, 'waiting'), gt(meetingGuests.expiresAt, new Date())))
      .returning({ id: meetingGuests.id });
    if (!updated.length) throw new MeetingError('This guest is no longer waiting.', 409);
  });
}

export async function revokeInvite(workspaceId: string, id: string) {
  await requireMeeting(workspaceId, id);
  await db.update(meetings).set({ inviteRevokedAt: new Date() })
    .where(and(eq(meetings.id, id), eq(meetings.workspaceId, workspaceId), isNull(meetings.inviteRevokedAt)));
}

export async function endMeeting(workspaceId: string, id: string) {
  const room = await requireMeeting(workspaceId, id);
  if (room.state === 'ended') return;
  const scope = and(eq(meetings.id, id), eq(meetings.workspaceId, workspaceId));
  await db.update(meetings).set({ state: 'ending' }).where(and(scope, eq(meetings.state, 'open')));
  await endRoom(room.providerId);
  await db.update(meetings).set({ state: 'ended' }).where(and(scope, eq(meetings.state, 'ending')));
}
