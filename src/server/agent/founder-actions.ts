import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '../db/client';
import { conversations, leadNotes, leads, messages } from '../db/schema';
import { cloudCallPermission, cloudRequestCallPermission } from '../integrations/whatsapp/send';
import { getPublisher } from '../realtime';
import { isWindowOpen } from '../services/conversations/window';
import { sendManualMessage } from '../services/messages/send';
import { VOICE_CHANNEL } from '../voice/channel';
import { adminPhones, callingHours } from './alert';
import { askClaude } from './brain';
import { checkReply } from './guard';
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
const firstName = (name: string) => (/^\+?\d/.test(name) ? 'Sir' : name.replace(/[_\s]+/g, ' ').trim().split(' ')[0].slice(0, 30) || 'Sir');

// WhatsApp allows free messages only for 24 hours after they last wrote. Outside that, this approved
// message reopens the chat; whatever the founder asked follows their reply.
async function reopen(workspaceId: string, lead: LeadRow, key: string) {
  const when = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(lead.createdAt);
  const name = firstName(lead.name);
  await sendManualMessage({
    workspaceId, leadId: lead.id, clientIdempotencyKey: `agent:reopen:${key}`,
    body: `Hello ${name}, this is an update on the enquiry you sent to Shotlin on ${when}.\n\nYour enquiry is still open and waiting for your reply. Tap "Continue" to carry on in this chat, or "Close enquiry" if you no longer need it`,
    waTemplate: { name: 'shotlin_enquiry_update', language: 'en', variables: [name, when] },
  });
}

const voiceOn = () => (process.env.AGENT_VOICE ?? 'off') === 'on';

const clockText = (at: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(at);
const later = (at?: Date | null) => Boolean(at && at.getTime() - Date.now() > 15 * 60_000);

// The plain message that goes with every call request, so they know what to tap and when the call comes.
export const callRequestText = (at?: Date | null) => later(at)
  ? `Sir, aapki ${clockText(at as Date)} ki call ke liye maine WhatsApp call request bheji hai 👇\nPlease "Allow" daba dijiye. Accept karne ke baad Shotlin se Arjun aapko thik ${clockText(at as Date)} par call karenge 📞`
  : 'Sir, aapse baat karne ke liye maine WhatsApp call request bheji hai 👇\nPlease "Allow" daba dijiye. Accept karte hi Shotlin se Arjun aapko turant call karenge 📞';
export const callRequestReminder = (at?: Date | null) => later(at)
  ? `Sir, upar call request bheji hai, please "Allow" daba dijiye. Arjun aapko ${clockText(at as Date)} par call karenge 📞`
  : 'Sir, upar call request bheji hai, please "Allow" daba dijiye. Accept karte hi Arjun aapko turant call karenge 📞';

// The AI calls the customer. With WhatsApp's permission it rings now (or at the meeting time, when one is
// booked for later); without it, the request goes with a plain message, and the call follows their "Allow".
export async function callLead(workspaceId: string, lead: LeadRow, purpose: string, key: string, at?: Date | null): Promise<string> {
  const who = label(lead);
  if (lead.tags.includes('opted-out')) return `Not called: ${who} asked us to stop messaging them.`;
  if (!voiceOn()) return 'AI calling is switched off on the server (AGENT_VOICE), so I could not call.';
  if (purpose.trim()) await setFounderTask(workspaceId, lead.id, purpose);
  const open = await chatOpen(workspaceId, lead.id);
  const allowed = await cloudCallPermission(lead.phone).catch(() => false);
  const say = (body: string, tag: string) => sendManualMessage({ workspaceId, leadId: lead.id, body, clientIdempotencyKey: `agent:${tag}:${key}` }).catch(() => undefined);
  if (allowed && later(at)) {
    if (open) await say(`Ji sir, ${clockText(at as Date)} par Shotlin se Arjun aapko WhatsApp call karenge 📞`, 'callat');
    return `${who} has allowed calls. The AI calls them at ${clockText(at as Date)}.`;
  }
  if (allowed && callingHours()) {
    if (open) await say('Ji, Shotlin se abhi aapko WhatsApp call aa raha hai 📞 Arjun aapki requirement samajhkar sab detail mein batayenge.', 'call');
    const request = { workspaceId, callId: `out-${randomUUID()}`, phone: lead.phone, name: lead.name, leadId: lead.id, sdpOffer: '', outbound: true, note: purpose };
    await getPublisher().set(`shotlin:voice:wish:${lead.id}`, '1', 'EX', 600);
    setTimeout(() => void getPublisher().publish(VOICE_CHANNEL, JSON.stringify(request)), open ? 5_000 : 500);
    return `📞 Calling ${who} now with the AI. You will get the call notes here after it ends.`;
  }
  await db.update(leads).set({ tags: [...new Set([...lead.tags, CALL_TAG])] }).where(eq(leads.id, lead.id));
  if (allowed) return `${who} has allowed calls, but it is outside calling hours (9 am to 10 pm). I will call when they next write to us in calling hours.`;
  if (!open) {
    await reopen(workspaceId, lead, key);
    return `${who} has not written to us in 24 hours, so WhatsApp lets me send only an approved message first. Sent. When they reply, the call request goes with a message to accept it, and the AI calls as soon as they tap Allow.`;
  }
  // WhatsApp allows one permission request a day: a second ask only reminds them of the first.
  if ((await getPublisher().set(`shotlin:voice:permission:${lead.id}`, '1', 'EX', 24 * 3_600, 'NX')) !== 'OK') {
    await say(callRequestReminder(at), 'callremind');
    return `A call request already went to ${who} today (WhatsApp allows one a day), so I reminded them to tap Allow. The AI calls them ${later(at) ? `at ${clockText(at as Date)}` : 'as soon as they do'}.`;
  }
  await say(callRequestText(at), 'callask');
  await cloudRequestCallPermission(lead.phone, later(at) ? `${clockText(at as Date)} ki call ke liye "Allow" dabaiye 📞` : 'Shotlin se call ke liye "Allow" dabaiye 📞');
  return `📨 Call request sent to ${who}, with a message asking them to tap Allow. The AI calls them ${later(at) ? `at ${clockText(at as Date)}` : 'the moment they tap Allow'}.`;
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
    await reopen(workspaceId, lead, key);
    return `${who} has not written to us in 24 hours, so I sent our approved follow-up message. When they reply, I do what you asked: "${instruction.slice(0, 160)}".`;
  }
  const rows = await db.select({ direction: messages.direction, kind: messages.kind, body: messages.body, state: messages.state })
    .from(messages).where(eq(messages.leadId, lead.id)).orderBy(desc(messages.sentAt)).limit(14);
  const turns = rows.filter((row) => row.state !== 'failed').reverse().map(toTurn);
  const written = await askClaude(lead.name, turns, `Your founder asked you to do this in this chat now: "${instruction.slice(0, 600)}". Write the next Shotlin message that does it, short, in the customer's language, using what the chat already says. Ask only what is still unknown. Never say the founder told you to.`, 90_000, 'sonnet');
  const reply = written.reply.trim();
  const blocked = checkReply(reply);
  if (!reply || blocked) return `I could not write it safely (${blocked ?? 'empty'}), nothing was sent. Tell me in other words.`;
  await sendManualMessage({ workspaceId, leadId: lead.id, body: reply, clientIdempotencyKey: `agent:ask:${key}` });
  return `✅ Sent to ${who}:\n\n${reply}\n\nWhen they answer, I carry on as you asked.`;
}
