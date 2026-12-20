import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { leads } from '../db/schema';
import { setFounderTask } from '../agent/founder-actions';
import { sendManualMessage } from '../services/messages/send';
import { AGREEMENT_DETAILS_ASK } from './send';

// The client signed the proposal: ask for what the agreement needs, and tell the sales agent to send it when known.
export async function askAgreementDetails(workspaceId: string, leadId: string) {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return;
  await setFounderTask(workspaceId, leadId, 'They accepted the proposal. Collect the agreement details (plan, business name, signatory, full address with PIN, GSTIN if any) and then send the agreement.');
  await sendManualMessage({ workspaceId, leadId, body: AGREEMENT_DETAILS_ASK, clientIdempotencyKey: `agent:agreement:ask:${leadId}:${new Date().toISOString().slice(0, 10)}` });
}
