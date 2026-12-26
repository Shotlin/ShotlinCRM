import { containsStorageLink, validAgreementLink } from './attachment-links';
import { pool } from '../../db/client';
import { isWindowOpen } from '../conversations/window';
import { listMetaTemplates } from '../../integrations/whatsapp/templates';
import { ownerNotice, reminders } from '../../agent/link-templates';

export type Inbound = { id: string; at: Date };
export async function lastReply(workspaceId: string, leadId: string): Promise<Inbound | undefined> {
  const { rows } = await pool.query(
    `select id,sent_at as at from messages where workspace_id=$1 and lead_id=$2
    and direction='inbound' and source='whatsapp' and provider_message_id is not null and state<>'failed'
    and sent_at<=now() order by sent_at desc,created_at desc limit 1`,
    [workspaceId, leadId],
  );
  return rows[0];
}
export const isOwner = (phone: string) =>
  (process.env.AGENT_ADMIN_PHONE ?? '').split(',').some((n) => n.trim() && n.trim() === phone);
export const noticeKey = (lead: string, reply?: Inbound) => 'agent:notice:' + lead + ':' + (reply?.id ?? 'first');
export const windowClosed = 'The 24-hour WhatsApp window is closed. Waiting for a reply.';
export class WindowClosed extends Error {
  constructor() {
    super(windowClosed);
  }
}
export async function requireOpen(workspaceId: string, leadId: string) {
  if (!isWindowOpen((await lastReply(workspaceId, leadId))?.at)) throw new WindowClosed();
}

export async function approved(spec: { name: string; body: string }) {
  return (await listMetaTemplates()).some(
    (t) =>
      t.name === spec.name &&
      t.language === 'en' &&
      t.supported &&
      t.category === 'UTILITY' &&
      t.body.trim() === spec.body &&
      t.variableCount === (spec === ownerNotice ? 0 : 1),
  );
}

type Payload = {
  body?: string | null;
  clientIdempotencyKey?: string | null;
  waTemplate?: { name: string; language: string; variables: string[] } | null;
};
export async function canDispatch(
  workspaceId: string,
  lead: { id: string; phone: string; tags: string[] },
  m: Payload,
) {
  const last = await lastReply(workspaceId, lead.id);
  const key = m.clientIdempotencyKey ?? '';
  const template = m.waTemplate;
  const text = m.body ?? '';
  if (containsStorageLink(text) || template?.variables.some(containsStorageLink)) return false;
  if (key.startsWith('agent:agreement:link:') && !validAgreementLink(text)) return false;
  const open = isWindowOpen(last?.at);
  // Never spend a delivery on generic chasing, even for older queued jobs.
  if (/^agent:(follow|nudge|close|callremind):/.test(key)) return false;
  if (key.startsWith('agent:permission:')) return open && !template && !lead.tags.includes('opted-out');
  if (key.startsWith('agent:notice:')) {
    if (!isOwner(lead.phone) || key !== noticeKey(lead.id, last)) return false;
    if (!template) return open;
    return (
      !open &&
      template.name === ownerNotice.name &&
      template.language === 'en' &&
      template.variables.length === 0 &&
      approved(ownerNotice)
    );
  }
  if (key.startsWith('agent:reminder:')) {
    if (open || !last || !template || isOwner(lead.phone) || template.language !== 'en') return false;
    const { eligibleLink } = await import('../../agent/link-reminder');
    const link = await eligibleLink(workspaceId, lead.id, key.slice('agent:reminder:'.length));
    if (!link || template.variables.length !== 1 || template.variables[0] !== link.reference) return false;
    const spec = reminders[link.kind];
    return template.name === spec.name && m.body === spec.body.replace('{{1}}', link.reference) && approved(spec);
  }
  if (!open) return false;
  if (key.startsWith('agent:proof:')) {
    const { reviewer } = await import('../../payments/review');
    return !template && reviewer() === lead.phone;
  }
  if (key.startsWith('agent:digest:') && !isOwner(lead.phone)) return false;
  // No customer-supplied template or stale owner notification can act as an exception.
  return (
    !template ||
    ![ownerNotice.name, reminders.payment.name, reminders.agreement.name, 'shotlin_lead_alert'].includes(template.name)
  );
}
