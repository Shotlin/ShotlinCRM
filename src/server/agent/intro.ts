import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { conversations, leads, messages } from '../db/schema';
import { isWindowOpen } from '../services/conversations/window';
import { sendManualMessage } from '../services/messages/send';
import { adminPhones } from './alert';
import { PENDING_TAG, makeProposal, storeProposal, type ProposalSpec } from '../proposals/send';
import { INTRO_TAG, introPackage, type Product } from './intro-text';

export { INTRO_TAG, introWelcome, products, type Product } from './intro-text';

async function waitToLeave(messageId: string) {
  for (let tries = 0; tries < 30; tries += 1) {
    const [row] = await db.select({ state: messages.state }).from(messages).where(eq(messages.id, messageId)).limit(1);
    if (row?.state !== 'queued') return row?.state ?? 'unknown';
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return 'queued';
}

// The lead for a number a founder wrote, created if we never talked to it.
export async function leadFor(workspaceId: string, phone: string, given: string, note: string) {
  let [lead] = await db.select().from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
  if (!lead) {
    const now = new Date();
    const id = randomUUID();
    await db.insert(leads).values({
      id, workspaceId, name: given || phone, company: '', phone, email: '', city: '', source: 'whatsapp',
      initialMessage: note, status: 'new', valueMinor: 0, currency: 'INR',
      ownerInitials: 'SR', tags: [], inPipeline: false, createdAt: now, lastActivityAt: now,
    });
    [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
  } else if (given && (lead.name === phone || lead.name.startsWith('+'))) {
    await db.update(leads).set({ name: given }).where(eq(leads.id, lead.id));
    lead.name = given;
  }
  return lead;
}

export type IntroRequest = { phone: string; product: Product; name: string };

// Sends a founder's introduction and returns the report for the founder.
export async function sendIntro(workspaceId: string, request: IntroRequest, messageId: string): Promise<string> {
  const { phone, product } = request;
  if (!/^\+\d{11,15}$/.test(phone)) return `I could not read the number "${phone}". Please send it with the country code, for example +91 98765 43210.`;
  if (adminPhones().includes(phone)) return `${phone} is a founder's number, so I did not send anything.`;

  const given = request.name.trim().slice(0, 80);
  const lead = await leadFor(workspaceId, phone, given, `Introduced by a founder on WhatsApp (${product})`);
  if (lead.tags.includes('opted-out')) return `Not sent: ${lead.name} (${phone}) asked us to stop messaging them.`;

  const [conversation] = await db.select({ lastInboundAt: conversations.lastInboundAt }).from(conversations)
    .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.leadId, lead.id))).limit(1);
  const who = `${lead.name === phone ? '' : `${lead.name} `}(${phone})`;
  const tags = (extra: string[]) => db.update(leads).set({ tags: [...new Set([...lead.tags.filter((tag) => !tag.startsWith(INTRO_TAG)), ...extra])] }).where(eq(leads.id, lead.id));

  try {
    if (isWindowOpen(conversation?.lastInboundAt)) {
      // They wrote to us in the last 24 hours: the full package goes now.
      const pack = introPackage(product, 'hinglish');
      const first = await sendManualMessage({ workspaceId, leadId: lead.id, body: [pack.first, pack.second].join('\n\n'), clientIdempotencyKey: `agent:intro:${messageId}:1` });
      const state = await waitToLeave(first.messageId);
      if (state === 'failed') return `Not sent to ${who}: WhatsApp refused the message.`;
      await tags([]);
      return `✅ Sent to ${who}: our company and FullMart details, then the ${product === 'fullmart' ? 'client showcase' : product} details with one question. When they reply, I carry on the chat.`;
    }
    await tags([`${INTRO_TAG}${product}`]);
    return `Waiting for ${who} to write. No paid introduction was sent. The details are ready for their reply.`;
  } catch (error) {
    return `Not sent to ${who}: ${error instanceof Error ? error.message : 'could not send'}`;
  }
}

// Save proposals for later when a chat is closed. Never buy a message to reopen it.
export async function sendProposalTo(workspaceId: string, request: { phone: string; name: string; spec: Omit<ProposalSpec, 'client'> }, messageId: string): Promise<string> {
  const { phone } = request;
  if (!/^\+\d{11,15}$/.test(phone)) return `I could not read the number "${phone}". Please send it with the country code.`;
  if (adminPhones().includes(phone)) return `${phone} is a founder's number, so I did not send anything.`;
  const given = request.name.trim().slice(0, 80);
  const lead = await leadFor(workspaceId, phone, given, 'Proposal requested by a founder on WhatsApp');
  if (lead.tags.includes('opted-out')) return `Not sent: ${lead.name} (${phone}) asked us to stop messaging them.`;
  const spec: ProposalSpec = { ...request.spec, client: given || (lead.name.startsWith('+') ? 'Sir' : lead.name) };
  const who = `${lead.name === phone ? '' : `${lead.name} `}(${phone})`;
  const [conversation] = await db.select({ lastInboundAt: conversations.lastInboundAt }).from(conversations)
    .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.leadId, lead.id))).limit(1);
  try {
    if (isWindowOpen(conversation?.lastInboundAt)) {
      const made = await makeProposal(workspaceId, lead.id, spec);
      const sent = await sendManualMessage({ workspaceId, leadId: lead.id, body: made.message, clientIdempotencyKey: `agent:proposal:${messageId}` });
      const delivery = await waitToLeave(sent.messageId);
      if (delivery === 'failed') return `The proposal is made but WhatsApp refused the message to ${who}. Link: ${made.url}`;
      if (!['sent', 'delivered', 'read'].includes(delivery)) return 'Proposal queued on WhatsApp. Delivery has not been confirmed.';
      return `✅ Proposal sent to ${who}: ${made.quote.modules.join(', ')}, ${spec.vendor} vendor, ₹${made.quote.oneTime.total.toLocaleString('en-IN')} one time or ₹${made.quote.monthly.total.toLocaleString('en-IN')} a month (+GST).\n\nTheir link: ${made.url}`;
    }
    const stored = await storeProposal(workspaceId, lead.id, spec);
    const product = stored.quote.modules.includes('food') && stored.quote.modules.length === 1 ? 'restaurant' : stored.quote.modules.includes('grocery') ? 'grocery' : 'fullmart';
    await db.update(leads).set({ tags: [...new Set([...lead.tags.filter((tag) => !tag.startsWith(INTRO_TAG)), `${INTRO_TAG}${product}`, PENDING_TAG])] }).where(eq(leads.id, lead.id));
    return `Proposal saved for ${who}. No message sent. The proposal link waits for their next reply.`;
  } catch (error) {
    return `Proposal not sent to ${who}: ${error instanceof Error ? error.message : 'could not make it'}`;
  }
}
