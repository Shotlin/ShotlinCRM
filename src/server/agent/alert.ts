import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { leads } from '../db/schema';
import { isWindowOpen } from '../services/conversations/window';
import { sendManualMessage } from '../services/messages/send';
import { lastReply } from '../services/messages/window-policy';
import { leadAlert } from './link-templates';
import { queueOwnerUpdate } from './owner-updates';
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
  // Why this lead is serious, in a few plain words.
  why?: string;
};

const titles = { meeting: 'CALL FIXED', ready: 'WANTS TO TALK. Time not fixed yet' };
const oneLine = (value: string, limit: number) => value.replace(/\s+/g, ' ').trim().slice(0, limit) || 'not told yet';

export function briefText(brief: Brief) {
  const time = brief.time?.trim();
  return [
    `🔔 ${time && /^(right )?now$/i.test(time) ? 'CALL NOW' : brief.why ? `HOT LEAD: ${brief.why}` : titles[brief.kind]}`,
    ...(time ? [`Time: ${time} (India)`] : []),
    `Name: ${brief.name}`,
    `Number: ${brief.phone}`,
    `\nProject brief:\n${brief.need.trim().slice(0, 700) || 'not told yet'}`,
    `Customer said:\n${brief.lastMessages.slice(-4).map((text) => `- ${oneLine(text, 160)}`).join('\n')}`,
    `Chat: https://crm.shotlin.in/inbox?leadId=${brief.leadId}`,
  ].join('\n');
}

// A serious lead is sent to every founder at once, one message per lead, kind and day. When a founder's
// window is closed the approved template carries it. If neither can go, it waits with the other updates.
// Returns true when at least one founder's message was really queued for sending.
export async function briefFounders(brief: Brief) {
  let sent = false;
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  for (const phone of adminPhones()) {
    if (phone === brief.phone) continue;
    const [admin] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.workspaceId, brief.workspaceId), eq(leads.phone, phone))).limit(1);
    if (!admin) continue;
    // A changed time is a new alert; otherwise one per lead, kind and day.
    const key = `agent:alert:${brief.kind}:${brief.leadId}:${phone}:${day}:${(brief.time ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    const variables = [oneLine(brief.name, 60), brief.phone, oneLine(brief.time ? `Call ${brief.time}. ${brief.need}` : brief.need, 300), oneLine(brief.lastMessages.at(-1) ?? '', 200)];
    try {
      const open = isWindowOpen((await lastReply(brief.workspaceId, admin.id))?.at);
      await sendManualMessage({
        workspaceId: brief.workspaceId, leadId: admin.id, clientIdempotencyKey: key,
        ...(open ? { body: briefText(brief) } : {
          body: leadAlert.body.replace(/\{\{(\d)\}\}/g, (_, n) => variables[Number(n) - 1]),
          waTemplate: { name: leadAlert.name, language: 'en', variables },
        }),
      });
      sent = true;
    } catch (error) {
      console.warn('[agent] founder brief held', error instanceof Error ? error.message : error);
      await queueOwnerUpdate({ workspaceId: brief.workspaceId, leadId: admin.id, clientIdempotencyKey: key, body: briefText(brief) })
        .catch(() => console.warn('[agent] owner brief pending'));
    }
  }
  return sent;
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
