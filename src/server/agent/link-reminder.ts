import { pool } from '../db/client';
import { sendInternalMessage } from '../services/messages/send';
import { approved } from '../services/messages/window-policy';
import { resolveShare } from '../services/share/store';
import { readPayToken } from '../payments/link';
import { amountsFor } from '../payments/send';
import { agentMode } from './policy';
import { reminders, type LinkKind } from './link-templates';
import { usesCloudTransport } from '../integrations/whatsapp/send';
import { stopChasing } from './chase';

export function reminderTime(now = new Date()) {
  const hour = new Date(+now + 19800000).getUTCHours();
  return hour >= 10 && hour < 18;
}

// Check again in the delivery worker. A reply, a newer send, a signature,
// an opt-out, a claim or a changed amount cancels an outstanding reminder.
export async function eligibleLink(
  workspace: string,
  lead: string,
  id: string,
): Promise<{ kind: LinkKind; reference: string } | null> {
  if (!reminderTime() || agentMode() !== 'auto' || !usesCloudTransport()) return null;
  const { rows } = await pool.query(
    `select m.body,m.client_idempotency_key as key,d.id,d.reference,d.status,i.body as reply
    from messages m join leads l on l.id=m.lead_id and l.workspace_id=m.workspace_id
    join lateral (select * from deal_documents where workspace_id=$1 and lead_id=$2 and kind='agreement'
      order by created_at desc limit 1) d on d.created_at<=m.sent_at
    join lateral (select sent_at,body from messages where workspace_id=$1 and lead_id=$2 and direction='inbound'
      and source='whatsapp' and provider_message_id is not null order by sent_at desc limit 1) i on i.sent_at<=now()-interval '24 hours'
    where m.workspace_id=$1 and m.lead_id=$2 and m.id=$3 and m.direction='outbound'
      and m.state in ('delivered','read') and m.provider_message_id is not null and m.hidden_at is null
      and m.sent_at between now()-interval '48 hours' and now()-interval '24 hours'
      and not (l.tags ?| array['opted-out','no-followup','agent-off','ai:not_buyer','ai:bot','ai:handover'])
      and not exists (select 1 from messages x where x.workspace_id=$1 and x.lead_id=$2 and x.sent_at>m.sent_at
        and x.client_idempotency_key is distinct from ('agent:reminder:'||$3))
      and not exists (select 1 from messages x where x.workspace_id=$1 and x.lead_id=$2 and x.sent_at>=d.created_at
        and x.client_idempotency_key like 'agent:reminder:%' and x.client_idempotency_key<>('agent:reminder:'||$3))
      and not exists (select 1 from payment_claims p where p.workspace_id=$1 and p.lead_id=$2 and p.created_at>=d.created_at)
      and not exists (select 1 from payments p join invoices inv on inv.id=p.invoice_id where p.workspace_id=$1 and inv.workspace_id=$1 and inv.lead_id=$2 and p.received_at>=d.created_at)`,
    [workspace, lead, id],
  );
  const row = rows[0];
  if (!row || !/^SHT-AGR-[0-9]{4}-[A-Z0-9]{4}$/.test(row.reference) || stopChasing(row.reply)) return null;
  const reference = row.reference;
  if (row.key?.startsWith('agent:agreement:link:') && row.status === 'sent') {
    const token = row.body.match(/\/s\/([\w-]{40,60})/)?.[1];
    const share = token && (await resolveShare(token));
    if (share && share.workspaceId === workspace && share.kind === 'agreement' && share.targetId === row.id)
      return { kind: 'agreement', reference };
  }
  if (/^(agent:pay:|voice:.*:pay$)/.test(row.key) && ['signed', 'client_signed'].includes(row.status)) {
    const token = row.body.match(/\/pay\/([\w-]+\.[\w-]+)/)?.[1];
    const request = token && readPayToken(token);
    const due = await amountsFor(workspace, lead);
    if (request && due.length === 1 && due[0].a > 0 && JSON.stringify(request.o) === JSON.stringify(due))
      return { kind: 'payment', reference };
  }
  return null;
}

export async function remindLinks() {
  if (agentMode() !== 'auto' || !usesCloudTransport() || !reminderTime()) return;
  const { rows } = await pool.query(`select workspace_id,lead_id,id from messages m where direction='outbound'
    and sent_at between now()-interval '48 hours' and now()-interval '24 hours'
    and state in ('delivered','read') and client_idempotency_key ~ '^(agent:agreement:link:|agent:pay:|voice:.*:pay$)'
    and not exists (select 1 from messages x where x.workspace_id=m.workspace_id and x.lead_id=m.lead_id and x.sent_at>m.sent_at)`);
  for (const row of rows) {
    const link = await eligibleLink(row.workspace_id, row.lead_id, row.id);
    if (!link) continue;
    const spec = reminders[link.kind];
    if (!(await approved(spec))) continue;
    await sendInternalMessage({
      workspaceId: row.workspace_id,
      leadId: row.lead_id,
      clientIdempotencyKey: 'agent:reminder:' + row.id,
      body: spec.body.replace('{{1}}', link.reference),
      waTemplate: { name: spec.name, language: 'en', variables: [link.reference] },
    });
  }
}
