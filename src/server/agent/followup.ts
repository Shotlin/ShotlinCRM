import { pool } from '../db/client';
import { agentMode } from './policy';
import { suppressed } from './restrictions';
import { sendManualMessage } from '../services/messages/send';
import { buyer } from './qualification';
import { requestedTime } from './requested';

export async function followUpSilent() {
  if (agentMode() !== 'auto') return;
  const { rows } = await pool.query(`
 select l.workspace_id,l.id,l.phone,l.tags,l.follow_up_at,p.facts,m.body,m.sent_at,m.id as request
 from leads l join sales_profiles p on p.lead_id=l.id and p.workspace_id=l.workspace_id
 join lateral(select body,sent_at,id from messages where workspace_id=l.workspace_id and lead_id=l.id and direction='inbound' order by sent_at desc limit 1)m on true
 where l.follow_up_at between now()-interval '5 minutes' and now() and m.sent_at>now()-interval '24 hours'
 and not (l.tags ?| array['agent-off','opted-out','no-followup','ai:handover','ai:not_buyer','ai:bot'])
 and not exists(select 1 from messages x where x.lead_id=l.id and x.direction='outbound' and x.sent_at>m.sent_at and coalesce(x.client_idempotency_key,'') not like 'agent:%')`);
  for (const row of rows) {
    if (
      suppressed(row) ||
      !buyer(row.facts) ||
      requestedTime(row.body, row.sent_at)?.getTime() !== +row.follow_up_at
    )
      continue;
    const claimed = await pool.query(
      'update leads set follow_up_at=null where workspace_id=$1 and id=$2 and follow_up_at=$3',
      [row.workspace_id, row.id, row.follow_up_at],
    );
    if (!claimed.rowCount) continue;
    await sendManualMessage({
      workspaceId: row.workspace_id,
      leadId: row.id,
      clientIdempotencyKey: 'agent:requested:' + row.request,
      body: 'Following up at the time you requested. Would you like to continue our conversation here?',
    }).catch(() => undefined);
  }
}
