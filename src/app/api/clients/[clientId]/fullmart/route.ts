import { and, desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { activityEvents, clients } from '@/server/db/schema';
import { fullmartDownload } from '@/server/fullmart/download';
import { decryptSecret } from '@/server/security/envelope';

export async function GET(request: Request, { params }: { params: Promise<{ clientId: string }> }) {
  const context = await getAuthContext();
  if (!context) return new NextResponse(null, { status: 401 });
  const { clientId } = await params;
  const [client] = await db.select({ id: clients.id }).from(clients).where(and(
    eq(clients.id, clientId), eq(clients.workspaceId, context.workspaceId),
  )).limit(1);
  if (!client) return new NextResponse(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const quoteNumber = query.get('estimate');
  const file = query.get('download');
  if (file) {
    if (context.role !== 'owner' && context.role !== 'admin') return new NextResponse(null, { status: 403 });
    if (!quoteNumber || !/^FM-[A-F0-9]{12}$/.test(quoteNumber)) return new NextResponse(null, { status: 404 });
    return fullmartDownload(context.workspaceId, clientId, quoteNumber, file);
  }

  const entries = await db.select({ metadata: activityEvents.metadata }).from(activityEvents).where(and(
    eq(activityEvents.workspaceId, context.workspaceId),
    eq(activityEvents.entityType, 'client'),
    eq(activityEvents.entityId, clientId),
    eq(activityEvents.action, 'fullmart.estimate'),
  )).orderBy(desc(activityEvents.createdAt));
  return NextResponse.json(entries.map(({ metadata }) => {
    const { encryptedPassword, pdfDocument, requirements, ...estimate } = metadata;
    const canDownload = context.role === 'owner' || context.role === 'admin';
    const scope = requirements && typeof requirements === 'object' ? requirements : null;
    const projectUrl = typeof estimate.quoteNumber === 'string' && /^FM-[A-F0-9]{12}$/.test(estimate.quoteNumber)
      ? '/login?' + new URLSearchParams({ client: clientId, fullmart: estimate.quoteNumber })
      : null;
    return { ...estimate, projectUrl,
      archive: canDownload && Boolean(scope) && Boolean(process.env.FULLMART_SOURCE_BUNDLE),
      internalPdf: canDownload && typeof pdfDocument === 'string',
      requirements: scope && 'lines' in scope ? scope.lines : [],
      ideas: scope && 'ideas' in scope ? scope.ideas : [],
      demoPassword: typeof encryptedPassword === 'string' ? decryptSecret(encryptedPassword) : null };
  }), { headers: { 'Cache-Control': 'private, no-store' } });
}
