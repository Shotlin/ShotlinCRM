import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { workspaces } from '@/server/db/schema';
import { getPrivateMedia } from '@/server/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The saved company signature picture, so the owner can check it before it goes on documents.
export async function GET() {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const [workspace] = await db.select({ key: workspaces.signatureKey }).from(workspaces).where(eq(workspaces.id, context.workspaceId)).limit(1);
  if (!workspace?.key) return NextResponse.json({ error: 'No signature saved' }, { status: 404 });
  try {
    const bytes = await getPrivateMedia(workspace.key);
    return new NextResponse(new Uint8Array(bytes), {
      headers: { 'Content-Type': 'image/png', 'Content-Length': String(bytes.length), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return NextResponse.json({ error: 'Picture unavailable' }, { status: 404 });
  }
}
