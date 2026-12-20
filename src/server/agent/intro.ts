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

// Approved WhatsApp templates (Hinglish), the only thing that can open a chat with a new number.
const templates: Record<Product, { name: string; body: (who: string) => string; what: string }> = {
  grocery: {
    name: 'shotlin_grocery_app',
    what: 'grocery',
    body: (who) => `Hello ${who} 🙏 Shotlin se.\n\nKirana aur grocery ke liye apna app: customer phone se order kare, aap dukaan app mein billing aur khata sambhalein, aur delivery wale ko order seedha mile.\n\nApni dukaan ke naam se kaisa dikhega, demo mein dekhna chahenge?`,
  },
  restaurant: {
    name: 'shotlin_restaurant_app',
    what: 'restaurant',
    body: (who) => `Hello ${who} 🙏 Shotlin se.\n\nRestaurant, cafe ya cloud kitchen ke liye apna khud ka order app: menu, online order, kitchen screen aur delivery, sab ek jagah. Order seedha aapke paas aata hai.\n\nDemo app try karna chahenge?`,
  },
  fullmart: {
    name: 'shotlin_demo_ready',
    what: 'demo',
    body: (who) => `Hello ${who} 🙏 Shotlin se.\n\nAapne app ya website ke baare mein message kiya tha. Jawab dene mein der hui, uske liye sorry.\n\nAapke liye live demo ready hai, phone mein install karke khud dekh sakte hain. Neeche button dabaiye, yahin bhej denge.`,
  },
};

async function waitToLeave(messageId: string) {
  for (let tries = 0; tries < 30; tries += 1) {
    const [row] = await db.select({ state: messages.state }).from(messages).where(eq(messages.id, messageId)).limit(1);
    if (row?.state !== 'queued') return row?.state ?? 'unknown';
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return 'queued';
}

const firstName = (name: string) => {
  const clean = name.replace(/[^\p{L}\s.'-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return clean && !/^\+?\d/.test(clean) ? clean.split(' ')[0].slice(0, 30) : 'Sir';
};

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
      const first = await sendManualMessage({ workspaceId, leadId: lead.id, body: pack.first, clientIdempotencyKey: `agent:intro:${messageId}:1` });
      const state = await waitToLeave(first.messageId);
      if (state === 'failed') return `Not sent to ${who}: WhatsApp refused the message.`;
      await sendManualMessage({ workspaceId, leadId: lead.id, body: pack.second, clientIdempotencyKey: `agent:intro:${messageId}:2` });
      await tags([]);
      return `✅ Sent to ${who}: our company and FullMart details, then the ${product === 'fullmart' ? 'client showcase' : product} details with one question. When they reply, I carry on the chat.`;
    }
    // A new or quiet number: WhatsApp allows only an approved template until they reply.
    const template = templates[product];
    const name = firstName(given || lead.name);
    const sent = await sendManualMessage({ workspaceId, leadId: lead.id, body: template.body(name), waTemplate: { name: template.name, language: 'en', variables: [name] }, clientIdempotencyKey: `agent:intro:${messageId}:t` });
    const state = await waitToLeave(sent.messageId);
    if (state === 'failed') return `Not sent to ${who}: WhatsApp refused the template (the number may not be on WhatsApp, or Meta limited messages to it today).`;
    await tags([`${INTRO_TAG}${product}`]);
    return `✅ Chat started with ${who}. WhatsApp lets us send only an approved message to a number that has not written to us in 24 hours, so I sent our ${template.what} message. As soon as they reply or tap a button, the full company and ${product === 'fullmart' ? 'FullMart' : product} details go automatically and I take the conversation forward.`;
  } catch (error) {
    return `Not sent to ${who}: ${error instanceof Error ? error.message : 'could not send'}`;
  }
}

// A founder asks for a proposal for a number. Open chat: the link goes now. Closed: the approved
// message opens the chat and the proposal link follows their first reply (run.ts).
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
      if ((await waitToLeave(sent.messageId)) === 'failed') return `The proposal is made but WhatsApp refused the message to ${who}. Link: ${made.url}`;
      return `✅ Proposal sent to ${who}: ${made.quote.modules.join(', ')}, ${spec.vendor} vendor, ₹${made.quote.oneTime.total.toLocaleString('en-IN')} one time or ₹${made.quote.monthly.total.toLocaleString('en-IN')} a month (+GST).\n\nTheir link: ${made.url}`;
    }
    const stored = await storeProposal(workspaceId, lead.id, spec);
    const product = stored.quote.modules.includes('food') && stored.quote.modules.length === 1 ? 'restaurant' : stored.quote.modules.includes('grocery') ? 'grocery' : 'fullmart';
    const template = templates[product];
    const name = firstName(spec.client);
    const opened = await sendManualMessage({ workspaceId, leadId: lead.id, body: template.body(name), waTemplate: { name: template.name, language: 'en', variables: [name] }, clientIdempotencyKey: `agent:intro:${messageId}:t` });
    if ((await waitToLeave(opened.messageId)) === 'failed') return `Not sent to ${who}: WhatsApp refused the opening message. The proposal is saved in the CRM under Deals.`;
    await db.update(leads).set({ tags: [...new Set([...lead.tags.filter((tag) => !tag.startsWith(INTRO_TAG)), `${INTRO_TAG}${product}`, PENDING_TAG])] }).where(eq(leads.id, lead.id));
    return `✅ Proposal made (${stored.quote.modules.join(', ')}, ${spec.vendor} vendor) and saved in the CRM. ${who} has not written to us in 24 hours, so WhatsApp allows only our approved ${template.what} message first. I sent it; as soon as they reply, the full details and the proposal link go automatically.`;
  } catch (error) {
    return `Proposal not sent to ${who}: ${error instanceof Error ? error.message : 'could not make it'}`;
  }
}
