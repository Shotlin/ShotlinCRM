import { and, desc, eq, gte, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import { agentPriceRequests, leads } from '../db/schema';
import { sendManualMessage } from '../services/messages/send';
import { adminPhones, callingHours } from './alert';
import { ringFounder } from './ring';

type Lead = { id: string; name: string; phone: string };

export const priceAlert = (id: number, lead: Lead, requirement: string) =>
  [
    `💰 PRICE NEEDED #${id}`,
    `Name: ${lead.name}`,
    `Number: ${lead.phone}`,
    `\nThey want:\n${requirement.slice(0, 700)}`,
    `\nReply here with #${id} and your price, for example:\n#${id} 45000, 25 days`,
    'I will write it to the customer and show you what I sent.',
    `Chat: https://crm.shotlin.in/inbox?leadId=${lead.id}`,
  ].join('\n');

// Founders decide every custom price. One open question per customer; newer details replace the old ones.
export async function askPrice(workspaceId: string, lead: Lead, requirement: string) {
  const [open] = await db.select().from(agentPriceRequests).where(and(eq(agentPriceRequests.leadId, lead.id), isNull(agentPriceRequests.answeredAt))).limit(1);
  if (open) {
    await db.update(agentPriceRequests).set({ requirement }).where(eq(agentPriceRequests.id, open.id));
    return;
  }
  // Only the first question of an hour rings.
  const [recent] = await db.select({ id: agentPriceRequests.id }).from(agentPriceRequests)
    .where(and(eq(agentPriceRequests.workspaceId, workspaceId), gte(agentPriceRequests.createdAt, new Date(Date.now() - 3_600_000)))).limit(1);
  const [made] = await db.insert(agentPriceRequests).values({ workspaceId, leadId: lead.id, requirement }).returning({ id: agentPriceRequests.id });
  const body = priceAlert(made.id, lead, requirement);
  for (const phone of adminPhones()) {
    const [owner] = await db.select({ leadId: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (!owner) continue;
    const send = (extra: { body: string; waTemplate?: { name: string; language: string; variables: string[] } }) =>
      sendManualMessage({ workspaceId, leadId: owner.leadId, clientIdempotencyKey: `agent:alert:price:${made.id}:${phone}`, ...extra });
    try {
      await send({ body });
    } catch {
      // Outside the 24-hour window only an approved template can reach the founder.
      const one = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 300);
      const variables = [one(lead.name), lead.phone, one(`Price needed #${made.id}. ${requirement}`), `Reply #${made.id} with your price`];
      await send({ body: `New lead needs you: ${variables[0]}, phone ${variables[1]}. Requirement: ${variables[2]} Last message: ${variables[3]}`, waTemplate: { name: 'shotlin_lead_alert', language: 'en', variables } })
        .catch((error) => console.warn('[agent] price question not sent', phone, error instanceof Error ? error.message : error));
    }
    // Not waited for: a ring takes a minute and other chats must not queue behind it.
    if (process.env.AGENT_PRICE_RING === 'on' && !recent && callingHours()) {
      void ringFounder(workspaceId, owner, 1).then((result) => console.log('[agent] price ring', phone, result)).catch((error) => console.warn('[agent] price ring failed', error instanceof Error ? error.message : error));
    }
  }
}

export const leadPrices = (leadId: string) =>
  db.select().from(agentPriceRequests).where(eq(agentPriceRequests.leadId, leadId)).orderBy(desc(agentPriceRequests.createdAt)).limit(3);
