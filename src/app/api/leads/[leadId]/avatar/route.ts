import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { leadAvatars } from '@/server/db/schema';

export const runtime = 'nodejs';

// A ~3 KB WebP profile photo. Browsers cache it for a day, so a long chat list stays light.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ leadId: string }> },
) {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { leadId } = await params;

  const [row] = await db
    .select({ imageBase64: leadAvatars.imageBase64 })
    .from(leadAvatars)
    .where(and(eq(leadAvatars.leadId, leadId), eq(leadAvatars.workspaceId, context.workspaceId)))
    .limit(1);
  if (!row?.imageBase64) return new NextResponse(null, { status: 404 });

  return new NextResponse(new Uint8Array(Buffer.from(row.imageBase64, 'base64')), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
