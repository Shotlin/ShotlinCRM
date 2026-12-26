// Practice: the AI calls a founder's number as if they were a new customer. practice-call.ts <+91...>
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads } from '../src/server/db/schema';
import { cloudCallPermission } from '../src/server/integrations/whatsapp/send';
import { getPublisher } from '../src/server/realtime';
import { VOICE_CHANNEL } from '../src/server/voice/channel';
(async () => {
  const phone = process.argv[2] ?? '+919775845587';
  const qualityTest = process.argv.includes('--quality-test');
  if (qualityTest) {
    const { isFounder } = await import('../src/server/voice/memory');
    if (!isFounder(phone) || process.env.AGENT_PHONE_LINE === 'bridge') throw new Error('Requires a founder number on the WhatsApp line');
  }
  const [lead] = await db.select().from(leads).where(eq(leads.phone, phone));
  if (!lead) throw new Error(`No lead with ${phone}`);
  if (!(await cloudCallPermission(phone).catch(() => false))) {
    console.log('NO CALL PERMISSION for', phone);
    process.exit(2);
  }
  const request = { workspaceId: lead.workspaceId, callId: `out-${randomUUID()}`, phone, name: lead.name, leadId: lead.id, sdpOffer: '', outbound: true, asClient: true, qualityTest };
  const subscribers = await getPublisher().publish(VOICE_CHANNEL, JSON.stringify(request));
  console.log(subscribers ? 'practice call requested' : 'voice service not listening', request.callId, subscribers);
  process.exit(0);
})().catch((error) => { console.error(error.message); process.exit(1); });
