import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/server/http/rate-limit';
import { verifySameOrigin } from '@/server/http/security';
import { meetJson, meetingFailure, requireHost } from '@/server/services/meetings/http';
import { meetingConfigured } from '@/server/services/meetings/realtimekit';
import { createMeeting, listMeetings } from '@/server/services/meetings/store';

const schema = z.object({ leadId: z.string().min(1).max(200).optional(), title: z.string().trim().min(1).max(120) });

export async function GET(request: NextRequest) {
  try {
    const { workspaceId } = await requireHost();
    const leadId = request.nextUrl.searchParams.get('leadId');
    if (leadId !== null && (!leadId || leadId.length > 200)) return meetJson({ error: 'Choose a contact.' }, 400);
    return meetJson({ rooms: await listMeetings(workspaceId, leadId ?? undefined), configured: meetingConfigured() });
  } catch (error) {
    return meetingFailure(error);
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) return meetJson({ error: 'Invalid origin.' }, 403);
  try {
    const { workspaceId } = await requireHost();
    if (!(await rateLimit(`meet-create:${workspaceId}`, 10, 60))) {
      return meetJson({ error: 'Too many meetings created. Try again in a minute.' }, 429);
    }
    const input = schema.safeParse(await request.json().catch(() => null));
    if (!input.success) return meetJson({ error: 'Enter a meeting title.' }, 400);
    return meetJson(await createMeeting(workspaceId, input.data.leadId, input.data.title), 201);
  } catch (error) {
    return meetingFailure(error);
  }
}
