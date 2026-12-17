// Sends hand-checked messages from a JSON file: send-list.ts <file>  [{ "phone", "text", "key" }]
// A chat is skipped if the customer has written since, so nothing stale goes out.
import { readFile } from 'node:fs/promises';
import { desc, eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads, messages } from '../src/server/db/schema';
import { sendManualMessage } from '../src/server/services/messages/send';

(async () => {
  const list = JSON.parse(await readFile(process.argv[2], 'utf8')) as { phone: string; text: string; key: string }[];
  for (const item of list) {
    try {
      const found = await db.select().from(leads).where(eq(leads.phone, item.phone));
      if (found.length !== 1) throw new Error(`expected one lead, found ${found.length}`);
      if (found[0].tags.includes('opted-out')) throw new Error('opted out');
      const [last] = await db.select({ direction: messages.direction }).from(messages).where(eq(messages.leadId, found[0].id)).orderBy(desc(messages.sentAt)).limit(1);
      if (last?.direction === 'inbound') throw new Error('the customer just wrote; left for the agent');
      const result = await sendManualMessage({ workspaceId: found[0].workspaceId, leadId: found[0].id, body: item.text, clientIdempotencyKey: item.key });
      console.log(item.phone, found[0].name, result.duplicate ? 'already sent' : 'queued');
    } catch (error) {
      console.log(item.phone, 'NOT SENT:', (error as Error).message);
    }
  }
  process.exit(0);
})();
