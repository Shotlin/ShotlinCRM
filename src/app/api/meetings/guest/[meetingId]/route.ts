import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/server/http/rate-limit';
import { verifySameOrigin } from '@/server/http/security';
import { meetJson, meetingFailure } from '@/server/services/meetings/http';
import { checkAdmission, requestAdmission } from '@/server/services/meetings/store';

const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('request'), name: z.string().trim().min(1).max(80), password: z.string().min(1).max(128) }),
  z.object({ action: z.literal('poll'), secret: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }),
]);

export async function POST(request: NextRequest, { params }: { params: Promise<{ meetingId: string }> }) {
  if (!verifySameOrigin(request)) return meetJson({ error: 'Invalid origin.' }, 403);
  try {
    const { meetingId } = await params;
    if (!z.uuid().safeParse(meetingId).success) return meetJson({ error: 'This meeting invite is unavailable.' }, 404);
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return meetJson({ error: 'Enter your name and meeting password.' }, 400);
    if (parsed.data.action === 'poll') return meetJson(await checkAdmission(meetingId, parsed.data.secret));

    const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    if (!(await rateLimit(`meet-ip:${ip.slice(0, 64)}`, 30, 60)
      && await rateLimit(`meet-password:${meetingId}`, 15, 60))) {
      return meetJson({ error: 'Too many join attempts. Try again in a minute.' }, 429);
    }
    const secret = await requestAdmission(meetingId, parsed.data.name, parsed.data.password);
    return meetJson({ secret }, 201);
  } catch (error) {
    return meetingFailure(error);
  }
}
