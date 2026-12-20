// Asks the voice service to phone someone on WhatsApp with the AI: voice-call.ts <+91...>
import { randomUUID } from 'node:crypto';
import { db } from '../src/server/db/client';
import { leads } from '../src/server/db/schema';
import { getPublisher } from '../src/server/realtime';
import { VOICE_CHANNEL } from '../src/server/voice/channel';

(async () => {
  const digits = (value: string) => value.replace(/\D/g, '');
  const wanted = digits(process.argv[2] ?? '');
  if (wanted.length < 10) throw new Error('Give a phone number with country code');
  const lead = (await db.select().from(leads)).find((row) => digits(row.phone) === wanted);
  if (!lead) throw new Error('No lead with that number');
  const request = { workspaceId: lead.workspaceId, callId: `out-${randomUUID()}`, phone: lead.phone, name: lead.name, leadId: lead.id, sdpOffer: '', outbound: true };
  const heard = await getPublisher().publish(VOICE_CHANNEL, JSON.stringify(request));
  console.log(heard ? 'Call requested.' : 'The voice service is not running.');
  process.exit(0);
})().catch((error) => { console.error('ERROR', error.message); process.exit(1); });
