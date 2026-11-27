import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { auth } from '@/server/auth/config';
import { rateLimit } from '@/server/http/rate-limit';
import { verifySameOrigin } from '@/server/http/security';
import { meetJson, meetingFailure, requireHost } from '@/server/services/meetings/http';
import { MeetingError, participantToken, startRecording } from '@/server/services/meetings/realtimekit';
import { saveRecording } from '@/server/services/meetings/recordings';
import { decideGuest, endMeeting, getMeetingStatus, recordingPrefix, requireMeeting, revokeInvite } from '@/server/services/meetings/store';

type Route = { params: Promise<{ meetingId: string }> };
const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('join') }),
  z.object({ action: z.literal('record') }),
  z.object({ action: z.literal('revoke') }),
  z.object({ action: z.literal('end') }),
  z.object({ action: z.literal('decide'), guestId: z.uuid(), admit: z.boolean() }),
]);

export async function GET(_request: NextRequest, { params }: Route) {
  try {
    const { workspaceId } = await requireHost();
    const { meetingId } = await params;
    return meetJson(await getMeetingStatus(workspaceId, meetingId));
  } catch (error) {
    return meetingFailure(error);
  }
}

export async function POST(request: NextRequest, { params }: Route) {
  if (!verifySameOrigin(request)) return meetJson({ error: 'Invalid origin.' }, 403);
  try {
    const { workspaceId, userId } = await requireHost();
    const { meetingId } = await params;
    const input = command.safeParse(await request.json().catch(() => null));
    if (!input.success) return meetJson({ error: 'Invalid meeting action.' }, 400);
    if (!(await rateLimit(`meet-host:${userId}`, 45, 60))) {
      return meetJson({ error: 'Too many meeting actions. Try again in a minute.' }, 429);
    }
    switch (input.data.action) {
      case 'join': {
        const room = await requireMeeting(workspaceId, meetingId);
        if (room.state !== 'open') throw new MeetingError('This meeting is closed.', 409);
        const session = await auth();
        const name = session?.user?.name ?? 'Shotlin host';
        return meetJson({ authToken: await participantToken(room.providerId, name, 'host', new Date(Date.now() + 4 * 60 * 60_000)) });
      }
      case 'record': {
        const room = await requireMeeting(workspaceId, meetingId);
        if (room.state !== 'open') throw new MeetingError('This meeting is closed.', 409);
        const recording = await startRecording(room.providerId, recordingPrefix(room.id));
        await saveRecording(recording.id, room.id, recording.status);
        break;
      }
      case 'decide':
        await decideGuest(workspaceId, meetingId, input.data.guestId, input.data.admit);
        break;
      case 'revoke':
        await revokeInvite(workspaceId, meetingId);
        break;
      case 'end':
        await endMeeting(workspaceId, meetingId);
        break;
    }
    return meetJson({ ok: true });
  } catch (error) {
    return meetingFailure(error);
  }
}
