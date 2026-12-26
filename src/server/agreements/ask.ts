import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { leads } from '../db/schema';
import { setFounderTask } from '../agent/founder-actions';
import { sendManualMessage } from '../services/messages/send';
import { AGREEMENT_DETAILS_ASK } from './send';

// A lead with this tag gets the details question as soon as they write again (set while the 24-hour chat is closed).
export const ASK_ON_REPLY = 'agreement-ask';

// The client signed the proposal: ask for what the agreement needs, and tell the sales agent to send it when known.
export async function askAgreementDetails(workspaceId: string, leadId: string) {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return;
  await setFounderTask(workspaceId, leadId, 'They accepted the proposal. For a business use GST, MSME (Udyam) or other registration. For a personal purchase without GST use name and address or optional masked Aadhaar. Never request ID numbers. Ask only for missing fields, not the address again. Confirm the extracted details with the customer before issuing the signing link.');
  await sendManualMessage({ workspaceId, leadId, body: AGREEMENT_DETAILS_ASK, clientIdempotencyKey: `agent:agreement:ask:${leadId}:${new Date().toISOString().slice(0, 10)}` });
}
