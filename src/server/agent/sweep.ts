import { sql } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMode } from './policy';
import { runAgent } from './run';

type Waiting = { workspace_id: string; lead_id: string; message_id: string; handled: string | null };

// The safety net: any chat where the customer spoke last and nothing has gone out is answered now.
// Runs often, costs nothing when nobody is waiting, and cannot send twice (one key per message).
export async function sweepUnanswered() {
  if (agentMode() !== 'auto') return;
  const found = await db.execute(sql`
    select x.workspace_id, x.lead_id, x.id as message_id,
           (select r.status from agent_runs r where r.message_id = x.id limit 1) as handled
    from (
      select distinct on (m.lead_id) m.workspace_id, m.lead_id, m.id, m.direction, m.sent_at
      from messages m where m.state <> 'failed' and m.sent_at > now() - interval '2 days'
      order by m.lead_id, m.sent_at desc, m.created_at desc
    ) x
    join leads l on l.id=x.lead_id
    where not (l.tags ?| array['agent-off','opted-out','restricted:+92','restricted:nonbuyer']) and x.direction = 'inbound' and x.sent_at < now() - interval '2 minutes' and x.sent_at > now() - interval '23 hours'
    order by x.sent_at
  `);
  let answered = 0;
  for (const row of found.rows as unknown as Waiting[]) {
    if (row.handled === 'closed') continue;
    if (row.handled) {
      // The agent tried and nothing reached the customer: a person has to look.
      await db.execute(sql`update leads set tags = tags || '["ai:handover"]'::jsonb where id = ${row.lead_id} and not tags @> '["ai:handover"]'::jsonb`);
      continue;
    }
    await runAgent({ workspaceId: row.workspace_id, leadId: row.lead_id, messageId: row.message_id })
      .catch((error) => console.error('[agent] sweep failed', row.lead_id, error instanceof Error ? error.message : error));
    answered += 1;
    if (answered >= 10) break;
  }
}
