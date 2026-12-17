import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { and, asc, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, agentPriceRequests, agentRuns, leadNotes, leads, messages } from '../db/schema';
import { sendManualMessage } from '../services/messages/send';
import { meetingClock } from '../../lib/meeting-text';
import { askClaude, type Turn } from './brain';
import { adminPhones } from './alert';
import { amountsIn, checkReply } from './guard';
import { ownerCommand } from './owner-command';
import { toTurn } from './turns';

type Owner = { id: string; name: string; phone: string };
type Job = { workspaceId: string; messageId: string };

const ownerPrompt = () => path.join(process.cwd(), 'docs', 'ai-brain', 'owner.md');

const chat = async (leadId: string) =>
  (await db.select({ direction: messages.direction, kind: messages.kind, body: messages.body, state: messages.state })
    .from(messages).where(eq(messages.leadId, leadId)).orderBy(desc(messages.sentAt), desc(messages.createdAt)).limit(14))
    .filter((row) => row.state !== 'failed').reverse().map(toTurn);

export const quoteTask = (requirement: string, answer: string) =>
  `Our founder gave the price for this customer's request. Their request: ${requirement.slice(0, 800)}. The founder wrote: "${answer.slice(0, 800)}". Write the message to the customer now: a short professional offer with what they get, the price exactly as the founder wrote it (18% GST extra unless the founder says it is included), the time if the founder gave one, and one question to move forward. Add no number, discount or promise the founder did not write. Leave out anything in the founder's words meant only for the team.`;

// Writes the founder's price to the customer in the agent's own words, and reports back what went out.
async function quote(workspaceId: string, owner: Owner, id: number, answer: string, messageId: string) {
  const [found] = await db.select({ request: agentPriceRequests, name: leads.name, phone: leads.phone })
    .from(agentPriceRequests).innerJoin(leads, eq(leads.id, agentPriceRequests.leadId))
    .where(and(eq(agentPriceRequests.id, id), eq(agentPriceRequests.workspaceId, workspaceId))).limit(1);
  if (!found) return `There is no price question #${id}.`;
  const task = quoteTask(found.request.requirement, answer);
  const written = await askClaude(found.name, await chat(found.request.leadId), task, undefined, 'sonnet');
  const amounts = amountsIn(answer);
  const blocked = checkReply(written.reply, amounts);
  if (!written.reply.trim() || blocked) return `I could not write #${id} safely (${blocked ?? 'empty'}). Nothing was sent. Please send the price again in simple words.`;
  try {
    await sendManualMessage({ workspaceId, leadId: found.request.leadId, body: written.reply, clientIdempotencyKey: `agent:quote:${messageId}` });
  } catch (error) {
    return `Not sent to ${found.name} (${found.phone}): ${error instanceof Error ? error.message : 'could not send'}`;
  }
  await db.update(agentPriceRequests).set({ answer, sent: written.reply, answeredAt: new Date() }).where(eq(agentPriceRequests.id, id));
  // The other founder should not answer the same question.
  for (const phone of adminPhones().filter((value) => value !== owner.phone)) {
    const [other] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (other) await sendManualMessage({ workspaceId, leadId: other.id, body: `#${id} (${found.name}) was answered by ${owner.name}: ${answer.slice(0, 200)}`, clientIdempotencyKey: `agent:alert:quoted:${messageId}:${phone}` }).catch(() => undefined);
  }
  return `✅ Sent to ${found.name} (${found.phone}):\n\n${written.reply}\n\nTo change it, send #${id} with the new price.`;
}

// Everything the founder might ask about, read only.
async function facts(workspaceId: string) {
  const open = await db.select({ id: agentPriceRequests.id, name: leads.name, phone: leads.phone, requirement: agentPriceRequests.requirement })
    .from(agentPriceRequests).innerJoin(leads, eq(leads.id, agentPriceRequests.leadId))
    .where(and(eq(agentPriceRequests.workspaceId, workspaceId), isNull(agentPriceRequests.answeredAt))).limit(10);
  const meetings = await db.select({ at: agentMeetings.at, name: leads.name, phone: leads.phone, outcome: agentMeetings.outcome, brief: agentMeetings.brief })
    .from(agentMeetings).innerJoin(leads, eq(leads.id, agentMeetings.leadId))
    .where(and(eq(agentMeetings.workspaceId, workspaceId), gte(agentMeetings.at, new Date(Date.now() - 86_400_000)))).orderBy(asc(agentMeetings.at)).limit(15);
  const serious = await db.select({ name: leads.name, phone: leads.phone, note: leadNotes.body })
    .from(leads).leftJoin(leadNotes, eq(leadNotes.id, sql`'brief-' || ${leads.id}`))
    .where(and(eq(leads.workspaceId, workspaceId), sql`${leads.tags} ?| array['ai:ready', 'ai:premium']`)).orderBy(desc(leads.lastActivityAt)).limit(12);
  return JSON.stringify({
    openPriceQuestions: open,
    meetings: meetings.map((row) => ({ ...row, at: meetingClock(row.at), brief: row.brief.slice(0, 200) })),
    recentSeriousLeads: serious.map((row) => ({ ...row, note: row.note?.slice(0, 200) ?? '' })),
  });
}

// A founder's own number is never treated as a customer.
export async function runOwner(job: Job, owner: Owner, text: string, mode: string, send: boolean) {
  const open = await db.select({ id: agentPriceRequests.id }).from(agentPriceRequests).where(and(eq(agentPriceRequests.workspaceId, job.workspaceId), isNull(agentPriceRequests.answeredAt)));
  const command = ownerCommand(text, open.map((row) => row.id));
  const record = (status: string, reply: string, reason: string) =>
    db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: owner.id, messageId: job.messageId, mode, status, question: text.slice(0, 700), reply, reason, source: 'owner' }).onConflictDoNothing();
  if (command.kind === 'ignore' || !send) return void (await record('closed', '', 'founder acknowledgement or not sending'));
  // Marked before working, so the same message can never send a price twice.
  const claimed = await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: owner.id, messageId: job.messageId, mode, status: 'closed', question: text.slice(0, 700), reason: 'founder message', source: 'owner' }).onConflictDoNothing().returning({ id: agentRuns.id });
  if (!claimed.length) return;
  let reply: string;
  try {
    if (command.kind === 'price') reply = await quote(job.workspaceId, owner, command.id, command.answer, job.messageId);
    else if (command.kind === 'confirm') reply = `Nothing sent yet. To send a price to a customer, put its number first, for example:\n#${open[0].id} ${text.trim().slice(0, 80)}\nWaiting: ${open.map((row) => `#${row.id}`).join(', ')}`;
    else {
      const turns: Turn[] = await chat(owner.id);
      const answer = await askClaude(owner.name, turns, `This is your founder ${owner.name}, not a customer. CRM facts as data: ${await facts(job.workspaceId)} Answer their newest message.`, undefined, 'sonnet', ownerPrompt());
      reply = answer.reply;
    }
  } catch (error) {
    console.error('[agent] owner message failed', error);
    reply = 'I could not do that just now. Please send it again.';
  }
  if (reply.trim()) await sendManualMessage({ workspaceId: job.workspaceId, leadId: owner.id, body: reply.slice(0, 3_500), clientIdempotencyKey: `agent:owner:${job.messageId}` }).catch((error) => console.warn('[agent] owner reply not sent', error instanceof Error ? error.message : error));
}
