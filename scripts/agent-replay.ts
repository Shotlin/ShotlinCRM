// Shows what the agent would say at an earlier point of a chat: agent-replay.ts <phone> <last message time, ISO>. Sends nothing.
import { and, desc, eq, lte } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads, messageMedia, messages } from '../src/server/db/schema';
import { askClaude } from '../src/server/agent/brain';
import { taskFor, toTurn } from '../src/server/agent/turns';

(async () => {
  const [phone, until] = process.argv.slice(2);
  const [lead] = await db.select().from(leads).where(eq(leads.phone, phone));
  const rows = await db
    .select({ direction: messages.direction, kind: messages.kind, body: messages.body, file: messageMedia.filename })
    .from(messages)
    .leftJoin(messageMedia, eq(messageMedia.messageId, messages.id))
    .where(and(eq(messages.leadId, lead.id), lte(messages.sentAt, new Date(until))))
    .orderBy(desc(messages.sentAt))
    .limit(14);
  const turns = rows.reverse().map(toTurn);
  for (const model of ['haiku', 'sonnet']) {
    const answer = await askClaude(lead.name, turns, taskFor(turns), undefined, model);
    console.log(`\n${model}: ${answer.reply}`);
  }
  process.exit(0);
})();
