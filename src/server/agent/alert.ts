import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { leads } from '../db/schema';
import { sendManualMessage } from '../services/messages/send';
import { ringFounder } from './ring';

export const adminPhones = () => (process.env.AGENT_ADMIN_PHONE ?? '').split(',').map((value) => value.trim()).filter(Boolean);

export type Brief = {
  workspaceId: string;
  leadId: string;
  name: string;
  phone: string;
  kind: 'meeting' | 'ready';
  time?: string;
  need: string;
  lastMessages: string[];
  replied: string;
};

const titles = { meeting: 'CALL FIXED', ready: 'WANTS TO TALK. Time not fixed yet' };
const oneLine = (value: string, limit: number) => value.replace(/\s+/g, ' ').trim().slice(0, limit) || 'not told yet';

export function briefText(brief: Brief) {
  const time = brief.time?.trim();
  return [
    `🔔 ${time && /^(right )?now$/i.test(time) ? 'CALL NOW' : titles[brief.kind]}`,
    ...(time ? [`Time: ${time} (India)`] : []),
    `Name: ${brief.name}`,
    `Number: ${brief.phone}`,
    `\nProject brief:\n${brief.need.trim().slice(0, 700) || 'not told yet'}`,
    `Customer said:\n${brief.lastMessages.slice(-4).map((text) => `- ${oneLine(text, 160)}`).join('\n')}`,
    `Chat: https://crm.shotlin.in/inbox?leadId=${brief.leadId}`,
  ].join('\n');
}

// Sends the brief to every founder, once per lead, kind and day. WhatsApp allows a free message only
// within 24 hours of the founder's own last message; after that the approved template carries it.
export async function briefFounders(brief: Brief) {
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  for (const phone of adminPhones()) {
    if (phone === brief.phone) continue;
    const [admin] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.workspaceId, brief.workspaceId), eq(leads.phone, phone))).limit(1);
    if (!admin) continue;
    // A changed time is a new alert; otherwise one per lead, kind and day.
    const key = `agent:alert:${brief.kind}:${brief.leadId}:${phone}:${day}:${(brief.time ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    const send = (extra: { body: string; waTemplate?: { name: string; language: string; variables: string[] } }) =>
      sendManualMessage({ workspaceId: brief.workspaceId, leadId: admin.id, clientIdempotencyKey: key, ...extra });
    try {
      await send({ body: briefText(brief) });
    } catch {
      const variables = [oneLine(brief.name, 60), brief.phone, oneLine(brief.time ? `Call ${brief.time}. ${brief.need}` : brief.need, 300), oneLine(brief.lastMessages.at(-1) ?? '', 200)];
      await send({
        body: `New lead needs you: ${variables[0]}, phone ${variables[1]}. Requirement: ${variables[2]} Last message: ${variables[3]}`,
        waTemplate: { name: 'shotlin_lead_alert', language: 'en', variables },
      }).catch((error) => console.warn('[agent] founder brief not sent', phone, error instanceof Error ? error.message : error));
    }
  }
}

export const callingHours = (now = Date.now()) => {
  const hour = new Date(now + 5.5 * 3_600_000).getUTCHours();
  return hour >= 9 && hour < 22;
};

// One ring to each founder for a new serious lead. Not waited for: other chats must not queue behind it.
export async function ringForLead(workspaceId: string, leadPhone: string) {
  if (!callingHours()) return;
  for (const phone of adminPhones()) {
    if (phone === leadPhone) continue;
    const [founder] = await db.select({ leadId: leads.id, name: leads.name, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (!founder) continue;
    void ringFounder(workspaceId, founder, 1).then((result) => console.log('[agent] lead ring', phone, result)).catch((error) => console.warn('[agent] lead ring failed', error instanceof Error ? error.message : error));
  }
}
