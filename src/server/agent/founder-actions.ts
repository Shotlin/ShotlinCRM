import {canCall} from './sales-store';
import { suppressed } from './restrictions';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '../db/client';
import { conversations, leadNotes, leads, messages } from '../db/schema';
import { cloudCallPermission } from '../integrations/whatsapp/send';
import { getPublisher } from '../realtime';
import { isWindowOpen } from '../services/conversations/window';
import { sendManualMessage, sendInternalMessage } from '../services/messages/send';
import { VOICE_CHANNEL } from '../voice/channel';
import { adminPhones, callingHours } from './alert';
import { askClaude } from './brain';
import { checkReply } from './guard';
import { meetingPending as later } from './reminder-time';
import { toTurn } from './turns';

// What a founder can ask the agent to do with a customer, from WhatsApp or on a call:
// call them, message them, and leave an instruction the sales agent follows in that chat.
export type LeadRow = typeof leads.$inferSelect;
export const CALL_TAG = 'call-wanted';
const digits = (value: string) => value.replace(/\D/g, '');
const DAY = 86_400_000;

// Customers matching a name or number, newest first. Founders are never matched.
export async function findLeads(workspaceId: string, who: string): Promise<LeadRow[]> {
  const rows = (await db.select().from(leads).where(eq(leads.workspaceId, workspaceId)).orderBy(desc(leads.lastActivityAt)))
    .filter((row) => !adminPhones().map(digits).includes(digits(row.phone)));
  const wanted = who.trim().toLowerCase();
  const number = wanted.match(/\d[\d\s-]{3,}\d/g)?.map(digits).sort((a, b) => b.length - a.length)[0] ?? '';
  if (number.length >= 4) {
    const exact = rows.filter((row) => digits(row.phone).endsWith(number.length >= 10 ? number.slice(-10) : number));
    if (exact.length) return exact;
  }
  const name = wanted.replace(/[\d+()-]/g, ' ').replace(/\b(ji|bhai|sir|sahab|ko|ka|ki|se)\b/g, ' ').replace(/[_\s]+/g, ' ').trim();
  if (name.length < 3) return [];
  const loose = (value: string) => value.toLowerCase().replace(/[_\s]+/g, ' ');
  return rows.filter((row) => loose(row.name).includes(name) || name.split(' ').every((part) => part.length > 2 && loose(row.name).includes(part)));
}

// A founder's standing instruction for one chat, followed by the sales agent and the calling agent for 3 days.
export async function setFounderTask(workspaceId: string, leadId: string, text: string) {
  const body = text.replace(/\s+/g, ' ').trim().slice(0, 600);
  await db.insert(leadNotes).values({ id: `task-${leadId}`, workspaceId, leadId, body, createdAt: new Date() })
    .onConflictDoUpdate({ target: leadNotes.id, set: { body, createdAt: new Date() } });
}
export async function founderTask(leadId: string) {
  const [note] = await db.select().from(leadNotes).where(and(eq(leadNotes.id, `task-${leadId}`), gte(leadNotes.createdAt, new Date(Date.now() - 3 * DAY)))).limit(1);
  return note?.body ?? null;
}

async function chatOpen(workspaceId: string, leadId: string) {
  const [conversation] = await db.select({ lastInboundAt: conversations.lastInboundAt }).from(conversations)
    .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.leadId, leadId))).limit(1);
  return isWindowOpen(conversation?.lastInboundAt);
}

const label = (lead: LeadRow) => `${lead.name.startsWith('+') ? '' : `${lead.name} `}(${lead.phone})`;
const voiceOn = () => (process.env.AGENT_VOICE ?? 'off') === 'on';

const clockText = (at: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(at);


// One interactive delivery includes both the meeting time and the Allow action.
export async function requestPermission(workspaceId: string, leadId: string, key: string, at?: Date | null) {
  const redis = getPublisher();
  const lock = `shotlin:voice:permission:${leadId}`;
  const token = randomUUID();
  if (await redis.set(lock, token, 'EX', 86400, 'NX') !== 'OK') return false;
  try {
    const when = at && later(at) ? clockText(at) + ' par' : 'abhi';
    const body = `Shotlin ke AI engineer Arjun se ${when} WhatsApp call ke liye “Allow” dabaiye.`;
    await sendInternalMessage({ workspaceId, leadId, body, clientIdempotencyKey: `agent:permission:${key}` });
    return true;
  } catch (error) {
    await redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end", 1, lock, token);
    throw error;
  }
}

export async function callLead(workspaceId: string, lead: LeadRow, purpose: string, key: string, at?: Date | null): Promise<string> {
  if (suppressed(lead) || lead.tags.includes('agent-off')) return 'Contact restricted';
  if(!await canCall(workspaceId,lead.id,true)) return 'Waiting for qualification and explicit call consent';
  const who = label(lead);
  if (lead.tags.includes('opted-out')) return `Not called: ${who} asked us to stop messaging them.`;
  if (!voiceOn()) return 'AI calling is switched off on the server (AGENT_VOICE), so I could not call.';
  if (!at && purpose.trim() && !key.startsWith('meetingnow:')) await setFounderTask(workspaceId, lead.id, purpose);
  const open = await chatOpen(workspaceId, lead.id);
  const allowed = await cloudCallPermission(lead.phone).catch(() => false);
  const say = (body: string, tag: string) => sendManualMessage({ workspaceId, leadId: lead.id, body, clientIdempotencyKey: `agent:${tag}:${key}` }).catch(() => undefined);
  if (allowed && later(at)) {
    if (open) await say(`Ji sir, ${clockText(at as Date)} par Shotlin se Arjun aapko WhatsApp call karenge 📞`, 'callat');
    return `${who} has allowed calls. The AI calls them at ${clockText(at as Date)}.`;
  }
  if (at && !later(at)) return 'Due now. The meeting worker will handle this call.';
  if (allowed && callingHours()) {
    if (open) await say('Ji, Shotlin se abhi aapko WhatsApp call aa raha hai 📞 Arjun aapki requirement samajhkar sab detail mein batayenge.', 'call');
    const request = { workspaceId, callId: `out-${randomUUID()}`, phone: lead.phone, name: lead.name, leadId: lead.id, sdpOffer: '', outbound: true, note: purpose };
    await getPublisher().set(`shotlin:voice:wish:${lead.id}`, '1', 'EX', 600);
    setTimeout(() => void getPublisher().publish(VOICE_CHANNEL, JSON.stringify(request)), open ? 5_000 : 500);
    return `📞 Calling ${who} now with the AI. You will get the call notes here after it ends.`;
  }
  if (!at || !open) await db.update(leads).set({ tags: [...new Set([...lead.tags, CALL_TAG])] }).where(eq(leads.id, lead.id));
  if (allowed) return `${who} has allowed calls, but it is outside calling hours (9 am to 10 pm). I will call when they next write to us in calling hours.`;
  if (!open) {
    return `Waiting for ${who} to reply. The 24-hour chat is closed, so no call request was sent.`;
  }
  if (!(await requestPermission(workspaceId, lead.id, key, at))) {
    return `A call request is already pending for ${who}. Waiting for permission.`;
  }
  return `Call request queued for ${who}. The AI calls them ${later(at) ? 'at ' + clockText(at as Date) : 'once they allow the call'}.`;
}

// A meeting was just booked: the call request goes now, so the call can happen at the meeting time.
export async function prepareMeetingCall(workspaceId: string, leadId: string, at: Date) {
  if (!voiceOn() || !later(at)) return;
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead || adminPhones().map(digits).includes(digits(lead.phone))) return;
  console.log('[agent] meeting call request', lead.phone, await callLead(workspaceId, lead, '', `booked:${leadId}:${at.getTime()}`, at));
}

// The agent writes to the customer what the founder asked, in its own words and their language.
export async function messageLead(workspaceId: string, lead: LeadRow, instruction: string, key: string): Promise<string> {
  const who = label(lead);
  if (lead.tags.includes('opted-out')) return `Not sent: ${who} asked us to stop messaging them.`;
  await setFounderTask(workspaceId, lead.id, instruction);
  if (!(await chatOpen(workspaceId, lead.id))) {
    return `Waiting for ${who} to reply. Your instruction was saved and no message was sent.`;
  }
  const rows = await db.select({ direction: messages.direction, kind: messages.kind, body: messages.body, state: messages.state })
    .from(messages).where(eq(messages.leadId, lead.id)).orderBy(desc(messages.sentAt)).limit(14);
  const turns = rows.filter((row) => row.state !== 'failed').reverse().map(toTurn);
  const written = await askClaude(lead.name, turns, `Your founder asked you to do this in this chat now: "${instruction.slice(0, 600)}". Write the next Shotlin message that does it, short, in the customer's language, using what the chat already says. Ask only what is still unknown. Never say the founder told you to.`, 90_000, 'sonnet', undefined, undefined, { workspaceId, task: 'Outreach' });
  const reply = written.reply.trim();
  const blocked = checkReply(reply);
  if (!reply || blocked) return `I could not write it safely (${blocked ?? 'empty'}), nothing was sent. Tell me in other words.`;
  await sendManualMessage({ workspaceId, leadId: lead.id, body: reply, clientIdempotencyKey: `agent:ask:${key}` });
  return `✅ Sent to ${who}:\n\n${reply}\n\nWhen they answer, I carry on as you asked.`;
}
