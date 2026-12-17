// How last month's customer messages would be split between ready replies, Haiku and Sonnet. Sends nothing.
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { messages } from '../src/server/db/schema';
import { pickModel } from '../src/server/agent/model';
import { readyReply } from '../src/server/agent/ready';

(async () => {
  const rows = await db.select({ body: messages.body }).from(messages).where(and(eq(messages.direction, 'inbound'), eq(messages.kind, 'text'), gt(messages.sentAt, new Date(Date.now() - 30 * 86_400_000))));
  const count: Record<string, number> = {};
  for (const { body } of rows) {
    const turns = [{ from: 'customer' as const, text: body }];
    const key = readyReply(turns) ? 'ready' : pickModel(turns, 'auto');
    count[key] = (count[key] ?? 0) + 1;
  }
  console.log(rows.length, 'messages', JSON.stringify(count));
  process.exit(0);
})();
