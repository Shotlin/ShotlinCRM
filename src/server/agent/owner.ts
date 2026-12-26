import { queueOwnerUpdate } from '../agent/owner-updates';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { and, asc, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, agentPriceRequests, agentRuns, conversations, leadNotes, leads, messages } from '../db/schema';
import { isWindowOpen } from '../services/conversations/window';
import { sendManualMessage } from '../services/messages/send';
import { meetingClock } from '../../lib/meeting-text';
import { askClaude, type ExtraFields, type Turn } from './brain';
import { adminPhones } from './alert';
import { amountsIn, checkReply } from './guard';
import { ownerCommand, phonesIn } from './owner-command';
import { products, sendIntro, sendProposalTo, type Product } from './intro';
import { customFrom, modulesFrom } from '../proposals/spec';
import { callLead, findLeads, messageLead, type LeadRow } from './founder-actions';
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
  const written = await askClaude(found.name, await chat(found.request.leadId), task, undefined, 'sonnet', undefined, undefined, { workspaceId, task: 'Quote' });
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
    if (other) await queueOwnerUpdate({ workspaceId, leadId: other.id, body: `#${id} (${found.name}) was answered by ${owner.name}: ${answer.slice(0, 200)}`, clientIdempotencyKey: `agent:alert:quoted:${messageId}:${phone}` }).catch(() => undefined);
  }
  return `✅ Sent to ${found.name} (${found.phone}):\n\n${written.reply}\n\nTo change it, send #${id} with the new price.`;
}

// Everything the founder might ask about, read only.
export async function facts(workspaceId: string, asked: string[]) {
  const open = await db.select({ id: agentPriceRequests.id, name: leads.name, phone: leads.phone, requirement: agentPriceRequests.requirement })
    .from(agentPriceRequests).innerJoin(leads, eq(leads.id, agentPriceRequests.leadId))
    .where(and(eq(agentPriceRequests.workspaceId, workspaceId), isNull(agentPriceRequests.answeredAt))).limit(10);
  const meetings = await db.select({ at: agentMeetings.at, name: leads.name, phone: leads.phone, outcome: agentMeetings.outcome, brief: agentMeetings.brief })
    .from(agentMeetings).innerJoin(leads, eq(leads.id, agentMeetings.leadId))
    .where(and(eq(agentMeetings.workspaceId, workspaceId), gte(agentMeetings.at, new Date(Date.now() - 86_400_000)))).orderBy(asc(agentMeetings.at)).limit(15);
  const serious = await db.select({ name: leads.name, phone: leads.phone, note: leadNotes.body })
    .from(leads).leftJoin(leadNotes, eq(leadNotes.id, sql`'brief-' || ${leads.id}`))
    .where(and(eq(leads.workspaceId, workspaceId), sql`${leads.tags} ?| array['ai:ready', 'ai:premium']`)).orderBy(desc(leads.lastActivityAt)).limit(12);
  // Everything we know about each number the founder wrote.
  const numbers = [];
  for (const phone of asked.slice(0, 5)) {
    const [lead] = await db.select().from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (!lead) { numbers.push({ phone, inCrm: false }); continue; }
    const [note] = await db.select({ body: leadNotes.body }).from(leadNotes).where(eq(leadNotes.id, `brief-${lead.id}`)).limit(1);
    const [meeting] = await db.select().from(agentMeetings).where(eq(agentMeetings.leadId, lead.id)).limit(1);
    const [conversation] = await db.select({ lastInboundAt: conversations.lastInboundAt }).from(conversations).where(eq(conversations.leadId, lead.id)).limit(1);
    const recent = (await chat(lead.id)).slice(-8).map((turn) => `${turn.from}: ${turn.text.slice(0, 300)}`);
    numbers.push({
      phone, inCrm: true, name: lead.name, city: lead.city, firstMessage: lead.initialMessage.slice(0, 300), tags: lead.tags.filter((tag) => !tag.startsWith('founder-intro:')),
      projectBrief: note?.body.slice(0, 900) ?? '', meeting: meeting ? `${meetingClock(meeting.at)}${meeting.outcome ? `, outcome ${meeting.outcome}` : ''}` : 'none',
      wroteToUsInLast24h: isWindowOpen(conversation?.lastInboundAt), recentChat: recent, crmLink: `https://crm.shotlin.in/inbox?leadId=${lead.id}`,
    });
  }
  return JSON.stringify({
    numbersInMessage: numbers,
    meetingReminders: 'Automatic: 10 minutes before every meeting listed here, both founders get a WhatsApp ring and a message with the name, number and project brief. Nothing to set.',
    openPriceQuestions: open,
    meetings: meetings.map((row) => ({ ...row, at: meetingClock(row.at), brief: row.brief.slice(0, 200) })),
    recentSeriousLeads: serious.map((row) => ({ ...row, note: row.note?.slice(0, 200) ?? '' })),
  });
}

// What the founder assistant may ask the code to do. Only "send_details" acts, with fixed texts.
const actionFields: ExtraFields = {
  action: { type: 'string', enum: ['none', 'send_details', 'send_proposal', 'call_lead', 'message_lead'] },
  customer: { type: 'string' },
  instruction: { type: 'string' },
  phone: { type: 'string' },
  product: { type: 'string', enum: products },
  customerName: { type: 'string' },
  proposalModules: { type: 'string' },
  proposalVendor: { type: 'string', enum: ['single', 'multi', 'unknown'] },
  proposalBusiness: { type: 'string' },
  proposalCustom: { type: 'string' },
};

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
      // A voice note or a typed message both arrive here as text.
      if (turns.length && turns[turns.length - 1].from === 'customer') turns[turns.length - 1] = { from: 'customer', text };
      const written = phonesIn(text);
      const answer = await askClaude(owner.name, turns, `This is your founder ${owner.name}, not a customer. CRM facts as data: ${await facts(job.workspaceId, written)} Answer their newest message.`, 120_000, 'sonnet', ownerPrompt(), actionFields, { workspaceId: job.workspaceId, task: 'Owner' });
      reply = answer.reply;
      // The AI only chooses; the code finds the customer and does the work.
      const ws = job.workspaceId;
      const instruction = String(answer.instruction ?? '').trim();
      // A number written in the message, or a name or number of a customer already in the CRM.
      const resolve = async (who: string): Promise<{ lead?: LeadRow; phone?: string; ask?: string }> => {
        const phone = String(answer.phone ?? '');
        if (phone && written.includes(phone)) return { lead: (await findLeads(ws, phone))[0], phone };
        const found = await findLeads(ws, who || phone);
        if (found.length === 1) return { lead: found[0], phone: found[0].phone };
        if (found.length > 1) return { ask: `Which one do you mean: ${found.slice(0, 4).map((row) => `${row.name} (${row.phone})`).join(', ')}?` };
        return { ask: `I could not find "${who || phone}" in the CRM. Send me their number.` };
      };
      const people = String(answer.customer ?? '').split('|').map((value) => value.trim()).filter(Boolean).slice(0, 5);
      const each = async (work: (lead: LeadRow, index: number) => Promise<string>) => {
        const reports: string[] = [];
        for (const [index, who] of (people.length ? people : ['']).entries()) {
          const found = await resolve(who);
          reports.push(found.lead ? await work(found.lead, index) : found.ask ?? 'Not found.');
        }
        return reports.join('\n\n');
      };
      if (answer.action === 'call_lead') {
        reply = await each((lead, index) => callLead(ws, lead, instruction, `${job.messageId}:${index}`));
      } else if (answer.action === 'message_lead') {
        reply = instruction ? await each((lead, index) => messageLead(ws, lead, instruction, `${job.messageId}:${index}`)) : 'What should I tell them?';
      } else if (answer.action === 'send_proposal') {
        const modules = modulesFrom(String(answer.proposalModules ?? ''));
        const vendor = answer.proposalVendor === 'single' ? 'single' : answer.proposalVendor === 'multi' ? 'multi' : null;
        const found = await resolve(people[0] ?? '');
        if (!found.phone) reply = found.ask ?? 'Send me their number.';
        else if (modules.length && vendor) reply = await sendProposalTo(ws, { phone: found.phone, name: String(answer.customerName ?? '') || (found.lead && !found.lead.name.startsWith('+') ? found.lead.name : ''), spec: { vendor, modules, business: String(answer.proposalBusiness ?? '').slice(0, 140), custom: customFrom(String(answer.proposalCustom ?? '')) } }, job.messageId);
        // Something is missing: the customer is asked, not the founder, and the proposal follows their answer.
        else if (found.lead) reply = await messageLead(ws, found.lead, `Send them the FullMart proposal. First ask what is still unknown: ${!modules.length ? 'which modules they need' : ''}${!modules.length && !vendor ? ' and ' : ''}${!vendor ? 'single vendor (one store) or multi vendor (many stores)' : ''}. ${instruction}`.trim(), job.messageId);
        else reply = `${found.phone} is new to us, so I need the modules and single or multi vendor to make the proposal.`;
      } else if (answer.action === 'send_details') {
        const product = (products as readonly string[]).includes(String(answer.product)) ? (answer.product as Product) : 'fullmart';
        const found = await resolve(people[0] ?? '');
        reply = found.phone ? await sendIntro(ws, { phone: found.phone, product, name: String(answer.customerName ?? '') }, job.messageId) : found.ask ?? 'Send me their number.';
      }
    }
  } catch (error) {
    console.error('[agent] owner message failed', error);
    reply = 'I could not do that just now. Please send it again.';
  }
  if (reply.trim()) await sendManualMessage({ workspaceId: job.workspaceId, leadId: owner.id, body: reply.slice(0, 3_500), clientIdempotencyKey: `agent:owner:${job.messageId}` }).catch((error) => console.warn('[agent] owner reply not sent', error instanceof Error ? error.message : error));
}
