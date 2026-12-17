// Rings one founder once and reports whether it was answered: ring-test.ts <phone>
import { eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads } from '../src/server/db/schema';
import { ringFounder } from '../src/server/agent/ring';

(async () => {
  const [lead] = await db.select().from(leads).where(eq(leads.phone, process.argv[2]));
  console.log(await ringFounder(lead.workspaceId, { leadId: lead.id, name: lead.name, phone: lead.phone }, 1));
  process.exit(0);
})().catch((error) => {
  console.error('ERROR', error.message);
  process.exit(1);
});
