import { randomUUID } from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { agentRuns, messageMedia, messages } from '../db/schema';
import { sendManualMessage } from '../services/messages/send';
import { adminPhones } from './alert';
import { lastSaid, stopChasing } from './chase';
import { askClaude } from './brain';
import { checkReply } from './guard';
import { agentMode, dueFollowUp } from './policy';
import { toTurn } from './turns';

const task = () =>
  `The customer has not replied to our last message. This is the only follow-up. Be gentle and avoid pressure. Write one or two short lines that make it easy to reply: offer to clarify one specific point from the discussion without asking them to commit, and do not repeat a line already in the chat. ` +
  'Return an empty reply if they declined, gave a later time that has not come yet, are not a buyer, are an existing customer with a running project, or a message would annoy them.';

type Silent = { workspace_id: string; lead_id: string; phone: string; name: string; message_id: string; sent_at: string; last_inbound_at: string; sent: number };

// AGENT_FOLLOWUPS: 'on' sends, 'preview' only prints what it would send.
export async function followUpSilent() {
  const setting = process.env.AGENT_FOLLOWUPS;
  if (agentMode() !== 'auto' || (setting !== 'on' && setting !== 'preview')) return;
  const found = await db.execute(sql`
    select l.workspace_id, l.id as lead_id, l.phone, l.name, x.id as message_id, x.sent_at, c.last_inbound_at,
      (select count(*)::int from messages f where f.lead_id = l.id and f.sent_at > c.last_inbound_at
         and f.client_idempotency_key ~ '^agent:(follow|close|nudge):') as sent
    from conversations c
    join leads l on l.id = c.lead_id
    join lateral (select id, direction, state, sent_at, client_idempotency_key from messages m where m.lead_id = l.id and m.state <> 'failed'
      order by m.sent_at desc, m.created_at desc limit 1) x on true
    where x.direction = 'outbound' and c.last_inbound_at > now() - interval '23 hours'
      and l.client_id is null
      and coalesce(x.client_idempotency_key,'') !~ '^(agent:(pay|agreement|reminder):|voice:.*:pay)'
      and exists (select 1 from messages i where i.workspace_id=l.workspace_id and i.lead_id=l.id and i.direction='inbound'
        and i.source='whatsapp' and i.provider_message_id is not null and i.sent_at>now()-interval '23 hours')
      and not exists (select 1 from agent_meetings am where am.lead_id = l.id and am.outcome = 'talked')
      and not (l.tags ?| array['opted-out', 'agent-off', 'ai:handover', 'ai:not_buyer', 'ai:bot', 'ai:ready', 'no-followup'])
      and not (l.phone = any(string_to_array(${adminPhones().join(',')}, ',')))
      and not exists (select 1 from whatsapp_chat_labels cl join whatsapp_labels w on w.label_id = cl.label_id and w.workspace_id = cl.workspace_id
        where cl.workspace_id = l.workspace_id and cl.remote_jid = c.remote_jid and w.name in ('Bad lead', 'Marketing client', 'Laundry client', 'New order'))
      and not exists (select 1 from agent_runs r where r.message_id = 'follow:' || x.id)
      and not exists (select 1 from agent_price_requests p where p.lead_id = l.id and p.answered_at is null)
      and (select count(*) from messages w where w.lead_id = l.id and w.sent_at > now() - interval '7 days'
        and w.client_idempotency_key ~ '^agent:(follow|close|nudge):') < 3
    order by c.last_inbound_at
  `);
  let handled = 0;
  for (const row of found.rows as unknown as Silent[]) {
    if (!dueFollowUp({ now: new Date(), lastOutboundAt: new Date(row.sent_at), lastInboundAt: new Date(row.last_inbound_at), sent: row.sent })) continue;
    try {
      await followUp(row);
    } catch (error) {
      console.error('[agent] follow-up failed', row.lead_id, error instanceof Error ? error.message : error);
    }
    handled += 1;
    if (handled >= 5) break;
  }
}

async function followUp(row: Silent) {
  const rows = await db
    .select({ direction: messages.direction, kind: messages.kind, body: messages.body, file: messageMedia.filename, state: messages.state })
    .from(messages)
    .leftJoin(messageMedia, eq(messageMedia.messageId, messages.id))
    .where(eq(messages.leadId, row.lead_id))
    .orderBy(desc(messages.sentAt), desc(messages.createdAt))
    .limit(14);
  const turns = rows.filter((item) => item.state !== 'failed').reverse().map(toTurn);
  if (stopChasing(lastSaid(turns))) {
    if (process.env.AGENT_FOLLOWUPS === 'preview') return console.log(`${row.name}: not chased, they asked for time or said no`);
    // Recorded, so this silence is not looked at again.
    await db.insert(agentRuns)
      .values({ id: randomUUID(), workspaceId: row.workspace_id, leadId: row.lead_id, messageId: `follow:${row.message_id}`, mode: 'auto', status: 'no_reply', question: '', reply: '', leadGroup: 'interested', handover: false, reason: 'they asked for time or said no', source: 'followup', costUsd: '0' })
      .onConflictDoNothing();
    return;
  }
  const answer = await askClaude(row.name, turns, task(), undefined, 'haiku', undefined, undefined, { workspaceId: row.workspace_id, task: 'Follow-up', messageId: `follow:${row.message_id}` });
  const send = Boolean(answer.reply.trim()) && !answer.handover && !checkReply(answer.reply) && !/https?:|₹|\d{3,}/i.test(answer.reply);
  if (process.env.AGENT_FOLLOWUPS === 'preview') {
    console.log(`\n${row.name} (follow-up ${row.sent + 1}): ${send ? answer.reply : `(stays quiet: ${answer.reason})`}`);
    return;
  }
  if (send) {
    await sendManualMessage({ workspaceId: row.workspace_id, leadId: row.lead_id, body: answer.reply, clientIdempotencyKey: `agent:follow:${row.message_id}` });
  }
  await db
    .insert(agentRuns)
    .values({ id: randomUUID(), workspaceId: row.workspace_id, leadId: row.lead_id, messageId: `follow:${row.message_id}`, mode: 'auto', status: send ? 'sent' : 'no_reply', question: '', reply: answer.reply, leadGroup: answer.group, handover: false, reason: answer.reason, source: 'followup', costUsd: String(answer.costUsd ?? 0) })
    .onConflictDoNothing();
}
