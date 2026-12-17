import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { messageMedia } from '@/server/db/schema';
import { getPrivateMedia } from '@/server/storage';
import { byteRange } from '@/server/storage/range';

export const runtime = 'nodejs';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ mediaId: string }> },
) {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { mediaId } = await params;

  const [media] = await db
    .select()
    .from(messageMedia)
    .where(and(eq(messageMedia.id, mediaId), eq(messageMedia.workspaceId, context.workspaceId)))
    .limit(1);
  if (!media || media.state !== 'ready') {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  try {
    const buffer = await getPrivateMedia(media.objectKey);
    const range = byteRange(request.headers.get('range'), buffer.length);
    if (range === 'invalid') return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${buffer.length}` } });
    const part = range ? buffer.subarray(range.start, range.end + 1) : buffer;
    return new NextResponse(new Uint8Array(part), {
      status: range ? 206 : 200,
      headers: {
        'Content-Type': media.mimeType,
        'Content-Length': String(part.length),
        'Accept-Ranges': 'bytes',
        ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${buffer.length}` } : {}),
        'Content-Disposition': `inline; filename="${(media.filename ?? 'attachment').replace(/["\\]/g, '')}"`,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Media unavailable' }, { status: 404 });
  }
}
