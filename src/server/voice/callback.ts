// A customer who wants a call: ask WhatsApp's permission if needed, then the AI calls them.
import { randomUUID } from 'node:crypto';
import { grantedCall, wantsCallNow } from '../agent/call-wish';
import { callingHours } from '../agent/alert';
import { cloudCallPermission, cloudRequestCallPermission } from '../integrations/whatsapp/send';
import { getPublisher } from '../realtime';
import { sendManualMessage } from '../services/messages/send';
import { VOICE_CHANNEL } from './channel';

type Lead = { id: string; name: string; phone: string; tags: string[] };

const digits = (value: string) => value.replace(/\D/g, '');

// Only one request per customer in this many seconds, so a repeated message never rings twice.
const QUIET = 10 * 60;

function voiceFor(phone: string) {
  const mode = process.env.AGENT_VOICE ?? 'off';
  if (mode === 'on') return true;
  return mode === 'test' && (process.env.AGENT_VOICE_TEST_PHONES ?? '').split(',').map(digits).includes(digits(phone));
}

// Returns true when this message was about a call and has been dealt with.
export async function handleCallWish(workspaceId: string, lead: Lead, text: string, messageId: string): Promise<boolean> {
  const granted = grantedCall(text);
  if (!granted && !wantsCallNow(text)) return false;
  if (!voiceFor(lead.phone) || !callingHours() || lead.tags.includes('opted-out')) return false;
  const redis = getPublisher();
  if (granted || (await cloudCallPermission(lead.phone).catch(() => false))) {
    if ((await redis.set(`shotlin:voice:wish:${lead.id}`, '1', 'EX', QUIET, 'NX')) !== 'OK') return true;
    await sendManualMessage({ workspaceId, leadId: lead.id, body: 'Ji, abhi aapko WhatsApp par call kar rahe hain 📞 Hamara AI assistant baat karega.', clientIdempotencyKey: `agent:call:${messageId}` });
    const request = { workspaceId, callId: `out-${randomUUID()}`, phone: lead.phone, name: lead.name, leadId: lead.id, sdpOffer: '', outbound: true };
    // A moment for the message to arrive before the phone rings.
    setTimeout(() => void redis.publish(VOICE_CHANNEL, JSON.stringify(request)), 5_000);
    return true;
  }
  // WhatsApp allows one permission request a day.
  if ((await redis.set(`shotlin:voice:permission:${lead.id}`, '1', 'EX', 24 * 3_600, 'NX')) !== 'OK') return false;
  try {
    await cloudRequestCallPermission(lead.phone, 'Call ke liye "Allow" dabaiye, hamara AI assistant turant aapko WhatsApp par call karega. Aap chahein to yahin se humein call bhi kar sakte hain 📞');
    return true;
  } catch (error) {
    console.warn('[voice] permission request failed', lead.phone, error instanceof Error ? error.message : error);
    return false;
  }
}
