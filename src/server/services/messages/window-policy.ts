import { suppressed } from '../../agent/restrictions';
import { containsStorageLink, validAgreementLink } from './attachment-links';
import { pool } from '../../db/client';
import { isWindowOpen } from '../conversations/window';
import { listMetaTemplates } from '../../integrations/whatsapp/templates';
import { leadAlert, ownerNotice, reminders } from '../../agent/link-templates';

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
      t.variableCount === (spec.body.match(/\{\{\d+\}\}/g) ?? []).length,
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
  if (suppressed(lead) || (lead.tags.includes('agent-off') && /^(agent|voice):/.test(m.clientIdempotencyKey ?? ''))) return false;
  const last = await lastReply(workspaceId, lead.id);
  const key = m.clientIdempotencyKey ?? '';
  const template = m.waTemplate;
  if (template && !isOwner(lead.phone) && !key.startsWith('agent:proof:')) {
    const {spending} = await import('../../agent/sales-store');
    if ((await spending(workspaceId)).paused) return false;
  }
  const text = m.body ?? '';
  if (containsStorageLink(text) || template?.variables.some(containsStorageLink)) return false;
  if (key.startsWith('agent:agreement:link:') && !validAgreementLink(text)) return false;
  const open = isWindowOpen(last?.at);
  // Never spend a delivery on generic chasing, even for older queued jobs.
  if (/^agent:(follow|nudge|close|callremind):/.test(key)) return false;
  if(key.startsWith('agent:requested:'))return open && !template && !lead.tags.some(t=>['no-followup','ai:handover'].includes(t)) && !!last && key==='agent:requested:'+last.id;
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
  // A serious lead reaches a founder at once, even when the founder's own window is closed.
  if (key.startsWith('agent:alert:') && template?.name === leadAlert.name) {
    return !open && isOwner(lead.phone) && template.language === 'en' && template.variables.length === 4 && approved(leadAlert);
  }
  if (key.startsWith('agent:reminder:')) {
    if (open || !last || !template || isOwner(lead.phone) || template.language !== 'en') return false;
    const { eligibleLink } = await import('../../agent/link-reminder');
    const link = await eligibleLink(workspaceId, lead.id, key.slice('agent:reminder:'.length));
    if (!link || template.variables.length !== 1 || template.variables[0] !== link.reference) return false;
    const spec = reminders[link.kind];
    return template.name === spec.name && m.body === spec.body.replace('{{1}}', link.reference) && approved(spec);
  }
  // A founder reopening a closed chat with a client who signed the proposal, to collect agreement details.
  if (key.startsWith('agent:reopen:agreement:')) {
    if (open || !template || isOwner(lead.phone) || lead.tags.includes('opted-out') || template.name !== 'shotlin_enquiry_update' || template.language !== 'en' || template.variables.length !== 2) return false;
    const signed = await pool.query(`select 1 from deal_documents where workspace_id=$1 and lead_id=$2 and kind='proposal' and status='client_signed' limit 1`, [workspaceId, lead.id]);
    if (!signed.rows?.length) return false;
    return (await listMetaTemplates()).some((t) => t.name === template.name && t.language === 'en' && t.supported && t.variableCount === 2);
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
    !([ownerNotice.name, reminders.payment.name, reminders.agreement.name, leadAlert.name] as string[]).includes(template.name)
  );
}
