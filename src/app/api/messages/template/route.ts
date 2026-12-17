import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthContext } from '@/server/auth/config';
import { rateLimit } from '@/server/http/rate-limit';
import { verifySameOrigin } from '@/server/http/security';
import { listMetaTemplates, renderTemplateText } from '@/server/integrations/whatsapp/templates';
import { sendManualMessage } from '@/server/services/messages/send';

const schema = z.object({
  leadId: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  language: z.string().min(2).max(20),
  variables: z.array(z.string().max(500)).max(10),
  clientIdempotencyKey: z.string().min(8).max(200),
});

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!(await rateLimit(`send:${context.workspaceId}`, 30, 60))) {
    return NextResponse.json({ error: 'Too many messages. Wait a moment before sending again.' }, { status: 429 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid template message' }, { status: 400 });
  const { name, language, variables, leadId, clientIdempotencyKey } = parsed.data;

  const template = (await listMetaTemplates()).find((item) => item.name === name && item.language === language);
  if (!template) return NextResponse.json({ error: 'That template is not approved in WhatsApp.' }, { status: 404 });
  if (!template.supported) return NextResponse.json({ error: template.note ?? 'The CRM cannot send this template yet.' }, { status: 409 });
  if (variables.length !== template.variableCount || variables.some((value) => !value.trim())) {
    return NextResponse.json({ error: `Fill in all ${template.variableCount} values for this template.` }, { status: 400 });
  }
  try {
    const result = await sendManualMessage({
      workspaceId: context.workspaceId,
      leadId,
      body: renderTemplateText(template.body, variables),
      waTemplate: { name, language, variables },
      clientIdempotencyKey,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Message could not be sent' }, { status: 409 });
  }
}
