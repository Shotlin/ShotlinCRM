// Sends the approved restaurant template: send-template.ts <phone>=<name to greet> ...
// Each person can get it only once.
import { eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads } from '../src/server/db/schema';
import { sendManualMessage } from '../src/server/services/messages/send';

const name = 'shotlin_restaurant_app';
const body = (who: string) =>
  `Hello ${who} 🙏 Shotlin se.\n\nRestaurant, cafe ya cloud kitchen ke liye apna khud ka order app: menu, online order, kitchen screen aur delivery, sab ek jagah. Order seedha aapke paas aata hai.\n\nDemo app try karna chahenge?`;

(async () => {
  for (const arg of process.argv.slice(2)) {
    const [phone, who] = arg.split('=');
    try {
      const found = await db.select().from(leads).where(eq(leads.phone, phone));
      if (found.length !== 1) throw new Error(`expected one lead, found ${found.length}`);
      if (found[0].tags.includes('opted-out')) throw new Error('opted out');
      const result = await sendManualMessage({ workspaceId: found[0].workspaceId, leadId: found[0].id, body: body(who), waTemplate: { name, language: 'en', variables: [who] }, clientIdempotencyKey: `template:${name}:${phone}` });
      console.log(phone, result.duplicate ? 'already sent' : 'queued');
    } catch (error) {
      console.log(phone, 'NOT SENT:', (error as Error).message);
    }
  }
  process.exit(0);
})();
