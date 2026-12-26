import { createHash } from 'node:crypto';
import { pool } from '../db/client';
import { isWindowOpen } from '../services/conversations/window';
import { approved, isOwner, lastReply, noticeKey } from '../services/messages/window-policy';
import { sendInternalMessage } from '../services/messages/send';
import { ownerNotice } from './link-templates';
import { usesCloudTransport } from '../integrations/whatsapp/send';

type Update = { workspaceId: string; leadId: string; body: string; clientIdempotencyKey: string };
type Pending = { event_key: string; body: string };
export function packUpdates(rows: Pending[]) {
  const groups: Array<{ keys: string[]; body: string }> = [];
  for (const row of rows) {
    const body = row.body.trim();
    let group = groups.at(-1);
    if (!group || group.body.length + body.length + 4 > 3800) {
      group = { keys: [], body: 'Shotlin CRM updates' };
      groups.push(group);
    }
    group.keys.push(row.event_key);
    group.body += '\n\n' + body;
  }
  return groups;
}

async function owner(workspace: string, id: string) {
  const res = await pool.query('select phone from leads where workspace_id=$1 and id=$2', [workspace, id]);
  return res.rows.length === 1 && isOwner(res.rows[0].phone);
}

export async function notifyOwnerOnce(workspace: string, id: string) {
  if (!(await owner(workspace, id))) return;
  const last = await lastReply(workspace, id);
  const key = noticeKey(id, last);
  // Also honour notices from the previous release and a queued notice that
  // was sent just before the 24 hour boundary. Outbound ticks never reset it.
  const existing = await pool.query(
    `select 1 from messages where workspace_id=$1 and lead_id=$2 and direction='outbound'
    and (client_idempotency_key=$3 or (sent_at>=$4 and wa_template->>'name' in ('shotlin_lead_alert','shotlin_crm_updates_v1'))) limit 1`,
    [workspace, id, key, last?.at ?? new Date(0)],
  );
  if (existing.rowCount) return;
  const open = isWindowOpen(last?.at);
  if (!open && (!usesCloudTransport() || !(await approved(ownerNotice)))) return;
  await sendInternalMessage({
    workspaceId: workspace,
    leadId: id,
    clientIdempotencyKey: key,
    body: open ? 'Shotlin CRM has new updates. Reply OK for the summary and any pending recordings.' : ownerNotice.body,
    waTemplate: open ? undefined : { name: ownerNotice.name, language: 'en', variables: [] },
  });
}

export async function queueOwnerUpdate(input: Update) {
  const { workspaceId, leadId, body, clientIdempotencyKey } = input;
  if (!(await owner(workspaceId, leadId))) return;
  const stored = await pool.query(
    `insert into owner_updates(workspace_id,lead_id,event_key,body)
    values($1,$2,$3,$4) on conflict do nothing`,
    [workspaceId, leadId, clientIdempotencyKey, body],
  );
  if (stored.rowCount) await notifyOwnerOnce(workspaceId, leadId);
}

// One durable batch per owner. If a job is retried, the same set of events
// always has the same message idempotency key.
export async function flushOwnerUpdates(workspace: string, lead: string, replyId: string) {
  if (!(await owner(workspace, lead))) return 0;
  const reply = await lastReply(workspace, lead);
  if (!reply || reply.id !== replyId || !isWindowOpen(reply.at)) return 0;
  const client = await pool.connect();
  try {
    await client.query('begin');
    const pending = await client.query<Pending>(
      `select event_key,body from owner_updates u where workspace_id=$1 and lead_id=$2
      and created_at<=(select created_at from messages where workspace_id=$1 and lead_id=$2 and id=$3)
      and (batch_key is null or exists (select 1 from messages m where m.workspace_id=u.workspace_id
        and m.client_idempotency_key=u.batch_key and m.state='failed'))
      order by created_at,event_key for update`,
      [workspace, lead, replyId],
    );
    for (const batch of packUpdates(pending.rows)) {
      const key =
        'agent:digest:' +
        lead +
        ':' +
        createHash('sha256')
          .update(JSON.stringify([replyId, batch.keys]))
          .digest('hex');
      await sendInternalMessage({ workspaceId: workspace, leadId: lead, clientIdempotencyKey: key, body: batch.body });
      await client.query(
        'update owner_updates set batch_key=$3 where workspace_id=$1 and lead_id=$2 and event_key=any($4::text[])',
        [workspace, lead, key, batch.keys],
      );
    }
    await client.query('commit');
    return pending.rows.length;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
