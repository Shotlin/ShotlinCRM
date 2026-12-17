// Runs the agent now on one lead's latest unanswered message: agent-answer.ts <lead name>
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads, messages } from '../src/server/db/schema';
import { runAgent } from '../src/server/agent/run';

(async () => {
  const found = await db.select().from(leads).where(eq(leads.name, process.argv[2]));
  if (found.length !== 1) throw new Error(`Expected one lead, found ${found.length}`);
  const [last] = await db.select({ id: messages.id }).from(messages).where(and(eq(messages.leadId, found[0].id), eq(messages.direction, 'inbound'))).orderBy(desc(messages.sentAt)).limit(1);
  await runAgent({ workspaceId: found[0].workspaceId, leadId: found[0].id, messageId: last.id });
  console.log('done');
  process.exit(0);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
