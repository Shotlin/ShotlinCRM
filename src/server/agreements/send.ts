import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNull, like, notInArray } from 'drizzle-orm';
import { db } from '../db/client';
import { clients, dealDocuments, leadNotes, leads, shareLinks } from '../db/schema';
import { createDeal } from '../services/deals/store';
import { createShareLink } from '../services/share/store';
import { PRICE, quote } from '../proposals/pricing';
import { agreementBlocks, agreementMessage, agreementSummary, milestonesFor, missingFor, type AgreementSpec } from './blocks';

export { AGREEMENT_DETAILS_ASK, agreementMessage, missingFor } from './blocks';

export type { AgreementSpec, Plan } from './blocks';
export const AGREEMENT_TITLE = ' · FullMart agreement';

const base = () => (process.env.PUBLIC_BASE_URL ?? process.env.AUTH_URL ?? 'https://crm.shotlin.in').replace(/\/$/, '');
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const clean = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);

// The client record the agreement names. The lead is linked to it.
async function clientFor(workspaceId: string, lead: typeof leads.$inferSelect, spec: AgreementSpec) {
  const notes = `Address: ${clean(spec.address, 300)}${spec.gstin ? ` · GSTIN ${clean(spec.gstin, 20).toUpperCase()}` : ''} · Signatory: ${clean(spec.signatory, 80)}`;
  const values = { name: clean(spec.signatory, 80), company: spec.party === 'individual' ? '' : clean(spec.business, 120), phone: lead.phone, notes };
  if (lead.clientId) {
    await db.update(clients).set(values).where(and(eq(clients.id, lead.clientId), eq(clients.workspaceId, workspaceId)));
    return lead.clientId;
  }
  const id = `client-${randomUUID()}`;
  await db.insert(clients).values({ id, workspaceId, city: '', email: '', ...values });
  await db.update(leads).set({ clientId: id, company: values.company }).where(eq(leads.id, lead.id));
  return id;
}

// The newest agreement the agent made for this lead.
export async function latestAgreement(workspaceId: string, leadId: string) {
  const [doc] = await db.select().from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.leadId, leadId), eq(dealDocuments.kind, 'agreement'), like(dealDocuments.title, `%${AGREEMENT_TITLE}`)))
    .orderBy(desc(dealDocuments.createdAt)).limit(1);
  return doc ?? null;
}

// Writes the agreement, stores it in the CRM (Deals) with its PDF and signature boxes, and makes the signing link.
export async function makeAgreement(workspaceId: string, lead: typeof leads.$inferSelect, spec: AgreementSpec, language: 'hinglish' | 'english' | 'bengali' = 'hinglish') {
  const missing = missingFor(spec);
  if (missing.length) throw new Error(`Missing: ${missing.join(', ')}`);
  const q = quote(spec.vendor, spec.modules);
  const full: AgreementSpec = { ...spec, modules: q.modules, business: clean(spec.business, 120), signatory: clean(spec.signatory, 80), address: clean(spec.address, 300), gstin: clean(spec.gstin, 20).toUpperCase(), custom: spec.custom.slice(0, 8) };
  const clientId = await clientFor(workspaceId, lead, full);
  const steps = milestonesFor(full);
  // A discount promised on a call comes off the final payment step, never more than the set maximum.
  const [promised] = await db.select({ body: leadNotes.body }).from(leadNotes).where(eq(leadNotes.id, `discount-${lead.id}`)).limit(1);
  const off = Math.min(PRICE.maxDiscount, Math.max(0, Number((() => { try { return JSON.parse(promised?.body ?? '{}').amount; } catch { return 0; } })()) || 0));
  if (off && steps.steps.length) {
    const last = steps.steps[steps.steps.length - 1];
    last.amountRupees -= off;
    last.title = `${last.title} (after Rs. ${off} discount)`;
    steps.base -= off;
  }
  const reference = `SHT-AGR-${today().slice(2, 4)}${today().slice(5, 7)}-${randomUUID().slice(0, 4).toUpperCase()}`;
  const id = await createDeal(workspaceId, {
    kind: 'agreement', clientId, leadId: lead.id, title: `${full.business}${AGREEMENT_TITLE}`, reference, status: 'draft',
    baseRupees: steps.base, gstRatePct: 18, issuedOn: today(), durationDays: 30, brief: agreementSummary(full),
    content: agreementBlocks(full), milestones: steps.steps,
  });
  // Only the newest unsigned agreement link stays open.
  const older = (await db.select({ id: dealDocuments.id }).from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.leadId, lead.id), eq(dealDocuments.kind, 'agreement'), notInArray(dealDocuments.status, ['signed', 'client_signed']), like(dealDocuments.title, `%${AGREEMENT_TITLE}`))))
    .map((row) => row.id).filter((other) => other !== id);
  if (older.length) await db.update(shareLinks).set({ revokedAt: new Date() }).where(and(eq(shareLinks.workspaceId, workspaceId), inArray(shareLinks.targetId, older), isNull(shareLinks.revokedAt)));
  const link = await createShareLink(workspaceId, 'agreement', id, 'Agreement sent on WhatsApp', 30);
  const url = `${base()}/s/${link.token}`;
  return { id, url, reference, message: agreementMessage(full, url, language) };
}

