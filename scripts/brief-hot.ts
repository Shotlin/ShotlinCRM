// Finds today's leads who are ready or very active and briefs the founders. "preview" sends nothing.
import { desc, eq, gt } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { conversations, leads, messageMedia, messages } from '../src/server/db/schema';
import { adminPhones, briefFounders, briefText, type Brief } from '../src/server/agent/alert';
import { askClaude } from '../src/server/agent/brain';
import { isDeferral, readyToTalk } from '../src/server/agent/policy';
import { toTurn } from '../src/server/agent/turns';

(async () => {
  const open = await db.select({ lead: leads }).from(conversations).innerJoin(leads, eq(leads.id, conversations.leadId)).where(gt(conversations.lastInboundAt, new Date(Date.now() - 24 * 3_600_000)));
  let count = 0;
  for (const { lead } of open) {
    if (adminPhones().includes(lead.phone) || lead.tags.includes('ai:not_buyer') || lead.tags.includes('ai:bot')) continue;
    const rows = await db
      .select({ direction: messages.direction, kind: messages.kind, body: messages.body, file: messageMedia.filename, sentAt: messages.sentAt, state: messages.state })
      .from(messages)
      .leftJoin(messageMedia, eq(messageMedia.messageId, messages.id))
      .where(eq(messages.leadId, lead.id))
      .orderBy(desc(messages.sentAt))
      .limit(20);
    const recent = rows.filter((row) => row.direction === 'inbound' && row.sentAt.getTime() > Date.now() - 24 * 3_600_000);
    const wants = recent.some((row) => readyToTalk(row.body));
    if (!wants) continue;
    const turns = rows.filter((row) => row.state !== 'failed').reverse().map(toTurn);
    const answer = await askClaude(lead.name, turns, 'Do not write a reply to the customer (set reply to an empty string). Judge the lead for our founders: set ready only if the customer wants to start, meet or talk, and write the brief.', undefined, 'haiku');
    if (answer.group === 'not_buyer' || answer.group === 'bot') continue;
    // recent is newest first: their latest word decides whether this is a "later".
    if (isDeferral(recent[0]?.body ?? '')) continue;
    const ready = wants || Boolean(answer.ready);
    if (!ready) continue;
    const kind: Brief['kind'] = answer.meetingTime ? 'meeting' : 'ready';
    const said = [...recent].reverse().map((row) => (row.kind === 'text' ? row.body : `[${row.kind}]`));
    const lastReply = rows.find((row) => row.direction === 'outbound' && row.state !== 'failed')?.body ?? '';
    const brief: Brief = { workspaceId: lead.workspaceId, leadId: lead.id, name: lead.name, phone: lead.phone, kind, need: answer.brief ?? '', lastMessages: said, replied: lastReply, time: answer.meetingTime };
    console.log(`\n${briefText(brief)}`);
    if (process.argv[2] === 'send') await briefFounders(brief);
    count += 1;
  }
  console.log(`\n${count} leads`);
  process.exit(0);
})();
