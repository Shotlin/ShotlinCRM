import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { usesCloudTransport } from '@/server/integrations/whatsapp/send';
import { listMetaTemplates } from '@/server/integrations/whatsapp/templates';

export const runtime = 'nodejs';

// Approved WhatsApp templates, and whether this CRM sends through the official API.
export async function GET() {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!usesCloudTransport()) return NextResponse.json({ mode: 'linked', templates: [] });
  return NextResponse.json({ mode: 'cloud', templates: await listMetaTemplates().catch(() => []) });
}
