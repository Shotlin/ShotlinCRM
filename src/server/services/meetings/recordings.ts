import { verify } from 'node:crypto';
import { and, eq, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client';
import { meetingRecordings, meetings } from '../../db/schema';
import { headObjectInBucket } from '../../storage';
import { recordingObjectKey } from './policy';
import { deactivateRoom, meetingBucket, MeetingError } from './realtimekit';
import { recordingPrefix } from './store';

const recordingEvent = z.object({
  event: z.literal('recording.statusUpdate'),
  recording: z.object({
    id: z.uuid().optional(),
    recordingId: z.uuid().optional(),
    meetingId: z.uuid(),
    status: z.string(),
    outputFileName: z.string().optional(),
  }),
});

const endEvent = z.object({
  event: z.literal('meeting.ended'),
  meeting: z.object({ id: z.uuid() }),
});

const statusMap = {
  INVOKED: 'starting',
  RECORDING: 'recording',
  UPLOADING: 'processing',
  UPLOADED: 'ready',
  ERRORED: 'failed',
} as const;

type RecordingState = typeof meetingRecordings.$inferInsert.state;
const newerStates: Record<RecordingState, RecordingState[]> = {
  starting: ['recording', 'processing', 'ready', 'failed'],
  recording: ['processing', 'ready', 'failed'],
  processing: ['ready', 'failed'],
  ready: [],
  failed: ['ready'],
};

export async function saveRecording(id: string, meetingId: string, status: string, objectKey: string | null = null) {
  const state = statusMap[status as keyof typeof statusMap];
  if (!state || (state === 'ready' && !objectKey)) return;
  const newer = newerStates[state];
  await db.insert(meetingRecordings).values({ id, meetingId, state, objectKey })
    .onConflictDoUpdate({
      target: meetingRecordings.id,
      set: { state, objectKey, updatedAt: new Date() },
      setWhere: and(eq(meetingRecordings.meetingId, meetingId),
        newer.length ? notInArray(meetingRecordings.state, newer) : undefined),
    });
}

export async function receiveMeetingEvent(body: Buffer, signature: string) {
  const key = process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY?.replace(/\\n/g, '\n');
  if (!key) throw new MeetingError('Recording webhooks are not configured.', 503);
  if (!verify('RSA-SHA256', body, key, Buffer.from(signature, 'base64'))) {
    throw new MeetingError('Invalid webhook signature.', 401);
  }
  const payload: unknown = JSON.parse(body.toString('utf8'));
  const ended = endEvent.safeParse(payload);
  if (ended.success) {
    const providerId = ended.data.meeting.id;
    const scope = eq(meetings.providerId, providerId);
    await db.update(meetings).set({ state: 'ending' }).where(and(scope, eq(meetings.state, 'open')));
    const [room] = await db.select({ id: meetings.id }).from(meetings)
      .where(and(scope, eq(meetings.state, 'ending')));
    if (room) {
      await deactivateRoom(providerId);
      await db.update(meetings).set({ state: 'ended' }).where(and(scope, eq(meetings.state, 'ending')));
    }
    return;
  }
  const parsed = recordingEvent.safeParse(payload);
  if (!parsed.success) return;
  const { recording } = parsed.data;
  const id = recording.id ?? recording.recordingId;
  if (!id) return;
  const [room] = await db.select({ id: meetings.id }).from(meetings).where(eq(meetings.providerId, recording.meetingId));
  if (!room) return;

  let objectKey = null;
  if (recording.status === 'UPLOADED') {
    objectKey = recordingObjectKey(recordingPrefix(room.id), recording.outputFileName ?? '');
    if (!objectKey) {
      await saveRecording(id, room.id, 'ERRORED');
      throw new MeetingError('The recording filename does not match the room.', 502);
    }
    const object = await headObjectInBucket(meetingBucket(), objectKey);
    if (!object?.sizeBytes) {
      await saveRecording(id, room.id, 'UPLOADING');
      throw new MeetingError('The MP4 is not yet available in the meeting bucket.', 503);
    }
  }

  await saveRecording(id, room.id, recording.status, objectKey);
}
