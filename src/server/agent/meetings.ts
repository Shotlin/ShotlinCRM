import { and, eq, isNull, lte } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, leads } from '../db/schema';
import { notifyWorkspace } from '../services/push';
import { meetingClock as clock, meetingLink } from '../../lib/meeting-text';
import { sendManualMessage } from '../services/messages/send';
import { adminPhones } from './alert';
import { REMIND_MINUTES, reminderDue } from './reminder-time';
import { ringFounder } from './ring';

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
  const founders = [];
  for (const phone of adminPhones()) {
    const [lead] = await db.select({ leadId: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (lead) founders.push(lead);
  }
  await notifyWorkspace(workspaceId, { title: 'Meeting soon', body: due.map((row) => `${row.name} ${clock(row.meeting.at)}`).join(', '), url: '/inbox', tag: 'meeting', kind: 'call' });
  const results = await Promise.all(
    founders.map((founder) => ringFounder(workspaceId, founder).catch((error) => `failed: ${error instanceof Error ? error.message : error}`)),
  );
  console.log('[agent] meeting ring', founders.map((founder, index) => `${founder.phone} ${results[index]}`).join(', '));

  for (const row of due) {
    const text = (founder: string) => [
      `⏰ MEETING ${clock(row.meeting.at)}`,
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
