import { pool } from '../db/client';
import { adminPhones } from '../agent/alert';
import { notifyOwnerOnce } from '../agent/owner-updates';
import { isWindowOpen } from '../services/conversations/window';
import { lastReply } from '../services/messages/window-policy';
import { sendInternalMessage } from '../services/messages/send';

export function reviewer() {
  const owners = adminPhones();
  const phone = process.env.PAYMENT_REVIEW_PHONE || process.env.CALL_REPORT_PHONE || (owners.length === 1 ? owners[0] : '');
  if (!owners.includes(phone)) throw new Error('Missing payment reviewer');
  return phone;
}

// A note pinned to the exact claim and inbound message survives a closed window.
// Copy the private media reference, never move the customer's attachment.
export async function flushProofs(workspace: string, ownerId?: string) {
  const owner = (await pool.query('select id from leads where workspace_id=$1 and phone=$2',[workspace,reviewer()])).rows[0];
  if (!owner) throw new Error('Missing payment reviewer chat');
  if (ownerId && owner.id !== ownerId) return 0;
  const result = await pool.query(`
    select p.id, n.body, a.id as media, 'agent:proof:'||p.id||':'||p.message_id as key
    from payment_claims p
    join lead_notes n on n.workspace_id=p.workspace_id and n.lead_id=p.lead_id and n.id='proof-'||p.id||'-'||p.message_id
    join messages m on m.workspace_id=p.workspace_id and m.lead_id=p.lead_id and m.id=p.message_id
      and m.direction='inbound' and m.source='whatsapp' and m.provider_message_id like 'wamid.%' and m.hidden_at is null
    left join message_media a on a.workspace_id=p.workspace_id and a.message_id=m.id
    where p.workspace_id=$1 and p.status='pending'
      and not exists (select 1 from messages s where s.workspace_id=p.workspace_id
        and s.client_idempotency_key='agent:proof:'||p.id||':'||p.message_id)
    order by p.id`, [workspace]);
  if (!result.rows.length) return 0;
  if (!isWindowOpen((await lastReply(workspace,owner.id))?.at)) {
    await notifyOwnerOnce(workspace,owner.id);
    return 0;
  }
  for (const row of result.rows) {
    const mediaId = row.media ? 'copy-'+row.key : undefined;
    if (mediaId) await pool.query(`insert into message_media
      (id,workspace_id,object_key,mime_type,media_kind,filename,size_bytes,checksum)
      select $1,workspace_id,object_key,mime_type,media_kind,'Payment-'||$2::text, size_bytes,checksum
      from message_media where workspace_id=$3 and id=$4 on conflict do nothing`,[mediaId,row.id,workspace,row.media]);
    await sendInternalMessage({workspaceId:workspace,leadId:owner.id,body:row.body,mediaId,clientIdempotencyKey:row.key});
  }
  return result.rows.length;
}
