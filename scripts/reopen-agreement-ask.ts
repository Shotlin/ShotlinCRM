// One-time: reopens the chat with signed-proposal customers whose 24-hour window is closed.
// Sends the approved "enquiry update" template and marks them so their reply gets the agreement details question.
// Usage: tsx scripts/reopen-agreement-ask.ts <phone> <name> <enquiry date> [<phone> <name> <date> ...]
import { eq } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { leads } from '../src/server/db/schema';
import { ASK_ON_REPLY } from '../src/server/agreements/ask';
import { setFounderTask } from '../src/server/agent/founder-actions';
import { sendInternalMessage } from '../src/server/services/messages/send';

const body = (name: string, date: string) =>
  `Hello ${name}, this is an update on the enquiry you sent to Shotlin on ${date}.\n\nYour enquiry is still open and waiting for your reply. Tap "Continue" to carry on in this chat, or "Close enquiry" if you no longer need it.`;
const digits = (value: string) => value.replace(/\D/g, '');

async function main() {
  const args = process.argv.slice(2);
  for (let i = 0; i + 2 < args.length; i += 3) {
    const [phone, name, date] = args.slice(i, i + 3);
    const all = await db.select().from(leads);
    const lead = all.find((row) => digits(row.phone).endsWith(digits(phone).slice(-10)));
    if (!lead) { console.log(`not found: ${phone}`); continue; }
    if (lead.tags.includes('opted-out')) { console.log(`skipped, opted out: ${lead.name}`); continue; }
    await db.update(leads).set({ tags: [...new Set([...lead.tags, ASK_ON_REPLY])] }).where(eq(leads.id, lead.id));
    await setFounderTask(lead.workspaceId, lead.id, 'They signed the proposal. Get the agreement details: business name, GST certificate or MSME (Udyam) or other registration, or for a personal purchase full name and address with PIN; signer name; monthly or one-time plan. Then make the agreement.');
    await sendInternalMessage({
      workspaceId: lead.workspaceId,
      leadId: lead.id,
      clientIdempotencyKey: `agent:reopen:agreement:${lead.id}`,
      body: body(name, date),
      waTemplate: { name: 'shotlin_enquiry_update', language: 'en', variables: [name, date] },
    });
    console.log(`queued: ${lead.name} ${lead.phone}`);
  }
  process.exit(0);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
