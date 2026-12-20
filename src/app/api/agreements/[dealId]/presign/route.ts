import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { verifySameOrigin } from '@/server/http/security';
import { applyCompanySignature } from '@/server/services/deals/presign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MESSAGE: Record<string, string> = {
  off: 'Signing every document is switched off in Settings > Company signature.',
  no_signature: 'Save the company signature and the signatory name in Settings > Company signature first.',
  no_file: 'Upload the PDF or write the document first.',
  closed: 'The client has already signed this, so it cannot change.',
  busy: 'The document changed at the same moment. Try again.',
};

// Puts the company signature on this document now (or again, for example after a new signature picture).
export async function POST(request: NextRequest, { params }: { params: Promise<{ dealId: string }> }) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (context.role !== 'owner') return NextResponse.json({ error: 'Only an owner can sign for Shotlin.' }, { status: 403 });
  try {
    const result = await applyCompanySignature(context.workspaceId, (await params).dealId);
    if (result.state === 'signed') return NextResponse.json({ ok: true, signedAt: result.signedAt.toISOString(), placement: result.placement });
    return NextResponse.json({ error: MESSAGE[result.state] ?? 'Could not sign this document.' }, { status: 409 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not sign this document.' }, { status: 409 });
  }
}
