import { meetJson, meetingFailure } from '@/server/services/meetings/http';
import { receiveMeetingEvent } from '@/server/services/meetings/recordings';

export async function POST(request: Request) {
  const signature = request.headers.get('rtk-signature');
  if (!signature) return meetJson({ error: 'Missing webhook signature.' }, 401);
  try {
    const body = Buffer.from(await request.arrayBuffer());
    if (body.length > 256_000) return meetJson({ error: 'Webhook payload is too large.' }, 413);
    await receiveMeetingEvent(body, signature);
    return new Response(null, { status: 204 });
  } catch (error) {
    return meetingFailure(error);
  }
}
