// Sends one approved message to one lead: send-one.ts <phone> <text file> <unique key>
import { readFile } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads } from '../src/server/db/schema';
import { sendManualMessage } from '../src/server/services/messages/send';

(async () => {
  const [phone, textFile, key] = process.argv.slice(2);
  const found = await db.select().from(leads).where(eq(leads.phone, phone));
  if (found.length !== 1) throw new Error(`Expected one lead for ${phone}, found ${found.length}`);
  const result = await sendManualMessage({ workspaceId: found[0].workspaceId, leadId: found[0].id, body: await readFile(textFile, 'utf8'), clientIdempotencyKey: key });
  console.log(found[0].name, result.duplicate ? 'already sent' : 'queued');
  process.exit(0);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
