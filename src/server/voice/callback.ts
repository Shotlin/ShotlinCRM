import {canCall} from '../agent/sales-store';
import {pool} from '../db/client';
// A customer who wants a call: ask WhatsApp's permission if needed, then the AI calls them.
import { randomUUID } from 'node:crypto';
import { meetingPending } from '../agent/reminder-time';
import { grantedCall, wantsCallNow } from '../agent/call-wish';
import { callingHours } from '../agent/alert';
import { cloudCallPermission } from '../integrations/whatsapp/send';
import { getPublisher } from '../realtime';
import { sendManualMessage } from '../services/messages/send';
import { VOICE_CHANNEL } from './channel';
import { CALL_TAG, requestPermission, founderTask } from '../agent/founder-actions';
import { db } from '../db/client';
import { agentMeetings, leads, messages } from '../db/schema';
import { and, eq, gte, like } from 'drizzle-orm';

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
  if (text.startsWith('[Call permission declined')) {
    if (lead.tags.includes(CALL_TAG)) await db.update(leads).set({ tags: lead.tags.filter((tag) => tag !== CALL_TAG) }).where(eq(leads.id, lead.id));
    return true;
  }
  const granted = grantedCall(text);
  if (!granted && !wantsCallNow(text)) return false;
  if (!voiceFor(lead.phone) || lead.tags.includes('opted-out')) return false;
  if (!await canCall(workspaceId,lead.id)) return false;
  if (/founder|sayan|owner|फाउंडर|मालिक|মালিক/i.test(text)) return false;
  if(granted){
    const pending=await pool.query("select 1 from messages where workspace_id=$1 and lead_id=$2 and client_idempotency_key like 'agent:permission:%' and state in ('sent','delivered','read') and sent_at>now()-interval '24 hours' limit 1",[workspaceId,lead.id]);
    if(!pending.rowCount)return false;
  }
  await pool.query('insert into sales_profiles(workspace_id,lead_id,consent_at) values($1,$2,now()) on conflict(lead_id) do update set consent_at=now()',[workspaceId,lead.id]);
  const redis = getPublisher();
  // Allowed ahead of a booked meeting: the call comes at the meeting time, not now.
  if (granted) {
    const [meeting] = await db.select().from(agentMeetings).where(eq(agentMeetings.leadId, lead.id)).limit(1);
    if (meeting?.brief.startsWith('[Founder]') && !meeting.outcome) return true;
    if (meeting && !meeting.outcome && meetingPending(meeting.at)) {
      const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(meeting.at);
      await sendManualMessage({ workspaceId, leadId: lead.id, body: `Shukriya sir 🙏 Aapki call request accept ho gayi. Shotlin se Arjun aapko ${when} par call karenge 📞`, clientIdempotencyKey: `agent:call:ok:${messageId}` });
      return true;
    }
    if (meeting && !meeting.outcome && Date.now() - meeting.at.getTime() < 600_000) return true;
    const [awaitingTime] = await db.select({ id: messages.id }).from(messages).where(and(
      eq(messages.workspaceId, workspaceId), eq(messages.leadId, lead.id), eq(messages.direction, 'outbound'),
      like(messages.clientIdempotencyKey, 'agent:await-time:%'), gte(messages.sentAt, new Date(Date.now() - 86_400_000)),
    )).limit(1);
    if (awaitingTime && (!meeting || meeting.outcome)) {
      await sendManualMessage({ workspaceId, leadId: lead.id, body: 'Thank you, call permission mil gayi. Aapko kis waqt call karna theek rahega?', clientIdempotencyKey: `agent:call:time:${messageId}` });
      return true;
    }
  }
  if (!callingHours()) return granted;
  const allowed = await cloudCallPermission(lead.phone).catch(() => false);
  if (!allowed && granted) return true;
  if (allowed) {
    if ((await redis.set(`shotlin:voice:wish:${lead.id}`, '1', 'EX', QUIET, 'NX')) !== 'OK') return true;
    await sendManualMessage({ workspaceId, leadId: lead.id, body: 'Ji, abhi aapko WhatsApp par call kar rahe hain 📞 Shotlin ke AI engineer Arjun baat karenge.', clientIdempotencyKey: `agent:call:${messageId}` });
    // What a founder asked for this customer goes into the call, and the call request is done.
    const note = (await founderTask(lead.id)) ?? '';
    if (lead.tags.includes(CALL_TAG)) await db.update(leads).set({ tags: lead.tags.filter((tag) => tag !== CALL_TAG) }).where(eq(leads.id, lead.id));
    const request = { workspaceId, callId: `out-${randomUUID()}`, phone: lead.phone, name: lead.name, leadId: lead.id, sdpOffer: '', outbound: true, note };
    // A moment for the message to arrive before the phone rings.
    setTimeout(() => void redis.publish(VOICE_CHANNEL, JSON.stringify(request)), 5_000);
    return true;
  }
  // A pending request already contains instructions. Do not send another bubble.
  try {
    await requestPermission(workspaceId, lead.id, messageId);
    return true;
  } catch (error) {
    console.warn('[voice] permission request failed', lead.phone, error instanceof Error ? error.message : error);
    return false;
  }
}
