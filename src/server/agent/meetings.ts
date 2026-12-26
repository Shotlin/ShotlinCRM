import {canCall} from './sales-store';
import { and, eq, gte, isNull, lte } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, leads } from '../db/schema';
import { notifyWorkspace } from '../services/push';
import { meetingClock as clock, meetingLink } from '../../lib/meeting-text';
import { queueOwnerUpdate } from './owner-updates';
import { VOICE_CHANNEL } from '../voice/channel';
import { adminPhones, callingHours } from './alert';
import { REMIND_MINUTES, reminderDue } from './reminder-time';
import { ringFounder } from './ring';
import { conversations } from '../db/schema';
import { isWindowOpen } from '../services/conversations/window';
import { cloudCallPermission } from '../integrations/whatsapp/send';
import { getPublisher } from '../realtime';
import { callLead } from './founder-actions';

const voiceOn = () => (process.env.AGENT_VOICE ?? 'off') === 'on';
const MEETING_CALL = 'This is the meeting they booked. Understand their business and full requirement (modules, single or multi vendor, city, budget, when to start), answer their questions, and when you know enough, offer to send the proposal.';

// Can the AI take this meeting? Only if WhatsApp lets us reach them: the chat is open (for the call request) or calls are allowed.
async function aiCanTake(leadId: string, phone: string) {
  if (!voiceOn() || adminPhones().includes(phone)) return false;
  const [conversation] = await db.select({ lastInboundAt: conversations.lastInboundAt }).from(conversations).where(eq(conversations.leadId, leadId)).limit(1);
  return isWindowOpen(conversation?.lastInboundAt) || (await cloudCallPermission(phone).catch(() => false));
}

// Rings the founders before each meeting, then sends who, when, what and the links.
export async function remindMeetings() {
  const soon = await db
    .select({ meeting: agentMeetings, name: leads.name, phone: leads.phone, tags:leads.tags })
    .from(agentMeetings)
    .innerJoin(leads, eq(leads.id, agentMeetings.leadId))
    .where(and(isNull(agentMeetings.remindedAt), isNull(agentMeetings.outcome), lte(agentMeetings.at, new Date(Date.now() + REMIND_MINUTES * 60_000))));
  const due = soon.filter((row) => !row.tags.includes('agent-off') && !row.tags.includes('opted-out') && reminderDue(row.meeting.at, new Date()));
  if (!due.length) return;
  // Marked first, so a restart never rings twice for the same meeting.
  for (const row of due) await db.update(agentMeetings).set({ remindedAt: new Date() }).where(eq(agentMeetings.leadId, row.meeting.leadId));

  const workspaceId = due[0].meeting.workspaceId;
  // The AI takes the meeting: the call request goes now (if needed), and the call itself at the meeting time.
  const aiTakes = new Set<string>();
  for (const row of due) {
    const [current] = await db.select({ tags: leads.tags }).from(leads).where(eq(leads.id, row.meeting.leadId)).limit(1);
    if (row.meeting.brief.startsWith('[Founder]')) continue;
    if (!current || current.tags.includes('opted-out') || current.tags.includes('agent-off')) continue;
    if (!(await aiCanTake(row.meeting.leadId, row.phone))) continue;
    aiTakes.add(row.meeting.leadId);
    if (!(await cloudCallPermission(row.phone).catch(() => false))) {
      const [lead] = await db.select().from(leads).where(eq(leads.id, row.meeting.leadId)).limit(1);
      if (lead) await callLead(workspaceId, lead, MEETING_CALL, `meeting:${row.meeting.leadId}:${row.meeting.at.getTime()}`, row.meeting.at).catch((error) => console.warn('[agent] meeting call request failed', error instanceof Error ? error.message : error));
    }
  }
  const founders = [];
  for (const phone of adminPhones()) {
    const [lead] = await db.select({ leadId: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (lead) founders.push(lead);
  }
  await notifyWorkspace(workspaceId, { title: 'Meeting soon', body: due.map((row) => `${row.name} ${clock(row.meeting.at)}`).join(', '), url: '/inbox', tag: 'meeting', kind: 'call' });
  // Founders are rung only for meetings the AI cannot take.
  if (!voiceOn() && due.some((row) => row.meeting.brief.startsWith('[Founder]'))) {
    const results = await Promise.all(
      founders.map((founder) => ringFounder(workspaceId, founder).catch((error) => `failed: ${error instanceof Error ? error.message : error}`)),
    );
    console.log('[agent] meeting ring', founders.map((founder, index) => `${founder.phone} ${results[index]}`).join(', '));
  }

  for (const row of due) {
    if (!row.meeting.brief.startsWith('[Founder]')) continue;
    const ai = aiTakes.has(row.meeting.leadId);
    const text = (founder: string) => [
      `⏰ MEETING ${clock(row.meeting.at)}`,
      ai ? '🤖 The AI will call them at the meeting time (call request sent if they had not allowed calls). Call notes come here after. If permission is missing, you will receive a status update.' : '',
      `Name: ${row.name}`,
      `Number: ${row.phone}`,
      row.meeting.brief.trim() ? `\nProject brief:\n${row.meeting.brief.trim().slice(0, 600)}` : '',
      `\nMessage them with your intro: ${meetingLink({ name: row.name, phone: row.phone, at: row.meeting.at, founder })}`,
      `Chat in CRM: https://crm.shotlin.in/inbox?leadId=${row.meeting.leadId}`,
    ].filter(Boolean).join('\n');
    for (const founder of founders) {
      await queueOwnerUpdate({workspaceId,leadId:founder.leadId,body:text(founder.name),
        clientIdempotencyKey:`agent:alert:remind:${row.meeting.leadId}:${row.meeting.at.getTime()}:${founder.phone}`})
        .catch(()=>console.warn('[agent] owner meeting notice pending'));
    }
  }
}

// At the confirmed time, check permission again and send a single call request to the voice service.
export async function callMeetingsNow() {
  if (!voiceOn() || !callingHours()) return;
  const now = Date.now();
  const rows = await db.select({ meeting: agentMeetings, lead: leads }).from(agentMeetings).innerJoin(leads, eq(leads.id, agentMeetings.leadId))
    .where(and(isNull(agentMeetings.outcome), gte(agentMeetings.at, new Date(now - 600_000)), lte(agentMeetings.at, new Date(now))));
  const redis = getPublisher();
  for (const { meeting, lead } of rows) {
    if (meeting.brief.startsWith('[Founder]') || !await canCall(meeting.workspaceId,lead.id,true)) continue;
    if (now - meeting.at.getTime() > 10 * 60_000 || lead.tags.includes('opted-out') || lead.tags.includes('agent-off') || adminPhones().includes(lead.phone)) continue;
    const key = `shotlin:voice:meeting:${lead.id}:${meeting.at.getTime()}`;
    if ((await redis.set(key, '1', 'EX', 3 * 3_600, 'NX')) !== 'OK') continue;
    // Already called a few minutes ago (they tapped Allow just before): no second call.
    if (await redis.get(`shotlin:voice:wish:${lead.id}`)) continue;
    const permission = await cloudCallPermission(lead.phone).catch(() => null);
    if (permission === null) {
      await redis.del(key);
      continue;
    }
    if (permission) {
      const [stillDue] = await db.select({ at: agentMeetings.at }).from(agentMeetings)
        .where(and(eq(agentMeetings.leadId, lead.id), eq(agentMeetings.at, meeting.at), isNull(agentMeetings.outcome))).limit(1);
      if (!stillDue) continue;
      const wish = `shotlin:voice:wish:${lead.id}`;
      if (await redis.set(wish, key, 'EX', 600, 'NX') !== 'OK') continue;
      const targets = await redis.publish(VOICE_CHANNEL, JSON.stringify({
        workspaceId: meeting.workspaceId, callId: key, phone: lead.phone, name: lead.name, leadId: lead.id,
        sdpOffer: '', outbound: true, note: MEETING_CALL,
      }));
      if (!targets) await redis.del(key, wish);
      continue;
    }
    // Permission may arrive during the grace period. Re-check without ringing the owner.
    await redis.expire(key, 30);
    if (await redis.set(key + ':permission-alert', '1', 'EX', 3600, 'NX') !== 'OK') continue;
    for (const phone of adminPhones()) {
      const [founder] = await db.select({ leadId: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, meeting.workspaceId), eq(leads.phone, phone))).limit(1);
      if (!founder) continue;
      await queueOwnerUpdate({ workspaceId: meeting.workspaceId, leadId: founder.leadId, body: `📞 ${lead.name} (${lead.phone}) did not allow the AI call for the ${clock(meeting.at)} meeting. Waiting for their permission.`, clientIdempotencyKey: `agent:alert:meetingfallback:${lead.id}:${meeting.at.getTime()}:${phone}` }).catch(() => undefined);

    }
  }
}
