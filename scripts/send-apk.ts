// Sends the restaurant demo app to one lead: send-apk.ts <phone> <unique key>
import { eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads } from '../src/server/db/schema';
import { sendManualMessage } from '../src/server/services/messages/send';
import { attachRestaurantApk } from '../src/server/agent/apk';

(async () => {
  const [phone, key] = process.argv.slice(2);
  const found = await db.select().from(leads).where(eq(leads.phone, phone));
  if (found.length !== 1) throw new Error(`Expected one lead for ${phone}, found ${found.length}`);
  const mediaId = await attachRestaurantApk(found[0].workspaceId);
  if (!mediaId) throw new Error('AGENT_RESTAURANT_APK is not set');
  const result = await sendManualMessage({ workspaceId: found[0].workspaceId, leadId: found[0].id, mediaId, body: 'Sir, ye hamara restaurant demo app hai (Android). Install karke dekhiye.', clientIdempotencyKey: key });
  console.log(result.duplicate ? 'already sent' : 'queued');
  process.exit(0);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
