import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db } from '@/server/db/client';
import { dealDocuments } from '@/server/db/schema';
import { sendClosingPayment } from '@/server/payments/send';
import { askAgreementDetails } from '@/server/agreements/ask';
import { z } from 'zod';
import { rateLimit } from '@/server/http/rate-limit';
import { verifySameOrigin } from '@/server/http/security';
import { requestChanges, submitClientSignature } from '@/server/services/deals/signing';
import { resolveShare } from '@/server/services/share/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('sign'), digest: z.string().regex(/^[a-f0-9]{64}$/), phone: z.string().max(20).transform(v => v.replace(/[ ()-]/g,'')).pipe(z.string().regex(/^\+?\d{7,15}$/)), name: z.string().max(120), title: z.string().max(120).default(''), signature: z.string().max(600_000), consent: z.boolean() }),
  z.object({ action: z.literal('changes'), name: z.string().max(120).default(''), message: z.string().max(2000) }),
]);

async function afterSigning(workspaceId: string, documentId: string) {
  const [doc] = await db.select({ leadId: dealDocuments.leadId, kind: dealDocuments.kind }).from(dealDocuments).where(eq(dealDocuments.id, documentId)).limit(1);
  if (!doc?.leadId) return;
  // A signed proposal is a yes: next comes the agreement, so its details are asked. A signed agreement gets the payment.
  if (doc.kind === 'proposal') await askAgreementDetails(workspaceId, doc.leadId);
  else await sendClosingPayment(workspaceId, doc.leadId);
}
// The signing link is the only credential. It is rate limited and refuses requests that come from another site.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!verifySameOrigin(request as never)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const { token } = await params;
  const requestHeaders = await headers();
  const ip = requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!(await rateLimit(`share-sign:${ip}`, 12, 60))) return NextResponse.json({ error: 'Too many attempts. Wait a minute.' }, { status: 429 });
  const link = await resolveShare(token);
  if (!link || link.kind !== 'agreement') return NextResponse.json({ error: 'This link is no longer available.' }, { status: 404 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Check your details and try again.' }, { status: 400 });
  try {
    if (parsed.data.action === 'sign') {
      await submitClientSignature(link, {
        name: parsed.data.name,
        title: parsed.data.title, phone: parsed.data.phone, digest: parsed.data.digest,
        signatureDataUrl: parsed.data.signature,
        consent: parsed.data.consent,
        ip,
        userAgent: requestHeaders.get('user-agent') ?? '',
      });
      // Signed means closed: the payment details follow on WhatsApp. Signing never waits for it.
      void afterSigning(link.workspaceId, link.targetId).catch((error) => console.warn('[sign] payment follow-up failed', error instanceof Error ? error.message : error));
    } else {
      await requestChanges(link, parsed.data.name, parsed.data.message);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not save your signature' }, { status: 409 });
  }
}
