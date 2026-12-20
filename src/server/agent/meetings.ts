import { and, eq, isNull, lte } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, leads } from '../db/schema';
import { notifyWorkspace } from '../services/push';
import { meetingClock as clock, meetingLink } from '../../lib/meeting-text';
import { sendManualMessage } from '../services/messages/send';
import { adminPhones } from './alert';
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
    .select({ meeting: agentMeetings, name: leads.name, phone: leads.phone })
    .from(agentMeetings)
    .innerJoin(leads, eq(leads.id, agentMeetings.leadId))
    .where(and(isNull(agentMeetings.remindedAt), isNull(agentMeetings.outcome), lte(agentMeetings.at, new Date(Date.now() + REMIND_MINUTES * 60_000))));
  const due = soon.filter((row) => reminderDue(row.meeting.at, new Date()));
  if (!due.length) return;
  // Marked first, so a restart never rings twice for the same meeting.
  for (const row of due) await db.update(agentMeetings).set({ remindedAt: new Date() }).where(eq(agentMeetings.leadId, row.meeting.leadId));

  const workspaceId = due[0].meeting.workspaceId;
  // The AI takes the meeting: the call request goes now (if needed), and the call itself at the meeting time.
  const aiTakes = new Set<string>();
  for (const row of due) {
    if (!(await aiCanTake(row.meeting.leadId, row.phone))) continue;
    aiTakes.add(row.meeting.leadId);
    if (!(await cloudCallPermission(row.phone).catch(() => false))) {
      const [lead] = await db.select().from(leads).where(eq(leads.id, row.meeting.leadId)).limit(1);
      if (lead) await callLead(workspaceId, lead, MEETING_CALL, `meeting:${row.meeting.leadId}:${row.meeting.at.getTime()}`).catch((error) => console.warn('[agent] meeting call request failed', error instanceof Error ? error.message : error));
    }
  }
  const founders = [];
  for (const phone of adminPhones()) {
    const [lead] = await db.select({ leadId: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (lead) founders.push(lead);
  }
  await notifyWorkspace(workspaceId, { title: 'Meeting soon', body: due.map((row) => `${row.name} ${clock(row.meeting.at)}`).join(', '), url: '/inbox', tag: 'meeting', kind: 'call' });
  // Founders are rung only for meetings the AI cannot take.
  if (due.some((row) => !aiTakes.has(row.meeting.leadId))) {
    const results = await Promise.all(
      founders.map((founder) => ringFounder(workspaceId, founder).catch((error) => `failed: ${error instanceof Error ? error.message : error}`)),
    );
    console.log('[agent] meeting ring', founders.map((founder, index) => `${founder.phone} ${results[index]}`).join(', '));
  }

  for (const row of due) {
    const ai = aiTakes.has(row.meeting.leadId);
    const text = (founder: string) => [
      `⏰ MEETING ${clock(row.meeting.at)}`,
      ai ? '🤖 The AI will call them at the meeting time (call request sent if they had not allowed calls). Call notes come here after. If they do not allow it, you get a ring at the meeting time.' : '',
      `Name: ${row.name}`,
      `Number: ${row.phone}`,
      row.meeting.brief.trim() ? `\nProject brief:\n${row.meeting.brief.trim().slice(0, 600)}` : '',
      `\nMessage them with your intro: ${meetingLink({ name: row.name, phone: row.phone, at: row.meeting.at, founder })}`,
      `Chat in CRM: https://crm.shotlin.in/inbox?leadId=${row.meeting.leadId}`,
    ].filter(Boolean).join('\n');
    for (const founder of founders) {
      const send = (extra: { body: string; waTemplate?: { name: string; language: string; variables: string[] } }) =>
        sendManualMessage({ workspaceId, leadId: founder.leadId, clientIdempotencyKey: `agent:alert:remind:${row.meeting.leadId}:${row.meeting.at.getTime()}:${founder.phone}`, ...extra });
      try {
        await send({ body: text(founder.name) });
      } catch {
        // Outside the 24-hour window only an approved template can reach the founder.
        const one = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 300) || 'not told yet';
        const variables = [one(row.name), row.phone, one(`Meeting ${clock(row.meeting.at)}. ${row.meeting.brief}`), 'Meeting reminder'];
        await send({ body: `New lead needs you: ${variables[0]}, phone ${variables[1]}. Requirement: ${variables[2]} Last message: ${variables[3]}`, waTemplate: { name: 'shotlin_lead_alert', language: 'en', variables } })
          .catch((error) => console.warn('[agent] meeting message not sent', founder.phone, error instanceof Error ? error.message : error));
      }
    }
  }
}

// At the meeting time the AI calls the lead. If they never allowed calls, a founder is rung instead.
export async function callMeetingsNow() {
  if (!voiceOn()) return;
  const now = Date.now();
  const rows = await db.select({ meeting: agentMeetings, lead: leads }).from(agentMeetings).innerJoin(leads, eq(leads.id, agentMeetings.leadId))
    .where(and(isNull(agentMeetings.outcome), lte(agentMeetings.at, new Date(now))));
  const redis = getPublisher();
  for (const { meeting, lead } of rows) {
    if (now - meeting.at.getTime() > 10 * 60_000 || !meeting.remindedAt || adminPhones().includes(lead.phone)) continue;
    if ((await redis.set(`shotlin:voice:meeting:${lead.id}:${meeting.at.getTime()}`, '1', 'EX', 3 * 3_600, 'NX')) !== 'OK') continue;
    // Already called a few minutes ago (they tapped Allow just before): no second call.
    if (await redis.get(`shotlin:voice:wish:${lead.id}`)) continue;
    if (await cloudCallPermission(lead.phone).catch(() => false)) {
      console.log('[agent] meeting call', lead.phone, await callLead(meeting.workspaceId, lead, MEETING_CALL, `meetingnow:${lead.id}:${meeting.at.getTime()}`).catch((error) => `failed: ${error instanceof Error ? error.message : error}`));
      continue;
    }
    // They did not allow the call: a founder takes it.
    for (const phone of adminPhones()) {
      const [founder] = await db.select({ leadId: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, meeting.workspaceId), eq(leads.phone, phone))).limit(1);
      if (!founder) continue;
      await sendManualMessage({ workspaceId: meeting.workspaceId, leadId: founder.leadId, body: `📞 ${lead.name} (${lead.phone}) did not allow the AI call for the ${clock(meeting.at)} meeting. Please call them yourself.`, clientIdempotencyKey: `agent:alert:meetingfallback:${lead.id}:${meeting.at.getTime()}:${phone}` }).catch(() => undefined);
      void ringFounder(meeting.workspaceId, founder, 1).catch(() => undefined);
    }
  }
}
