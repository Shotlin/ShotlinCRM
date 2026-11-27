import { and, eq } from 'drizzle-orm';
import { db } from '@/server/db/client';
import { meetingRecordings, meetings } from '@/server/db/schema';
import { meetJson, meetingFailure, requireHost } from '@/server/services/meetings/http';
import { meetingBucket } from '@/server/services/meetings/realtimekit';
import { signObjectDownload } from '@/server/storage';

type Route = { params: Promise<{ meetingId: string; recordingId: string }> };

export async function GET(_request: Request, { params }: Route) {
  try {
    const { workspaceId } = await requireHost();
    const { meetingId, recordingId } = await params;
    const [recording] = await db.select({ objectKey: meetingRecordings.objectKey }).from(meetingRecordings)
      .innerJoin(meetings, eq(meetings.id, meetingRecordings.meetingId))
      .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId),
        eq(meetingRecordings.id, recordingId), eq(meetingRecordings.state, 'ready')));
    if (!recording?.objectKey) return meetJson({ error: 'Recording not available.' }, 404);
    const url = await signObjectDownload(meetingBucket(), recording.objectKey, 60 * 60);
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch (error) {
    return meetingFailure(error);
  }
}
