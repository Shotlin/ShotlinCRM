import { and, desc, eq, inArray, isNull, like } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, dealDocuments, leads, shareLinks } from '../db/schema';
import { attachDealFile, createDeal } from '../services/deals/store';
import { createShareLink } from '../services/share/store';
import { PROPOSAL_TITLE, proposalMessage, specFromDeal, specReference, type ProposalSpec } from './spec';
import { quote } from './pricing';
import { renderProposal } from './render';

export type { ProposalSpec } from './spec';
export const PENDING_TAG = 'proposal-pending';

const base = () => (process.env.PUBLIC_BASE_URL ?? process.env.AUTH_URL ?? 'https://crm.shotlin.in').replace(/\/$/, '');
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

// The newest proposal the system made for this lead, and what it contained.
export async function latestProposal(workspaceId: string, leadId: string) {
  const [doc] = await db.select().from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.leadId, leadId), eq(dealDocuments.kind, 'proposal'), like(dealDocuments.title, `%${PROPOSAL_TITLE}`)))
    .orderBy(desc(dealDocuments.createdAt)).limit(1);
  return doc ? { doc, spec: specFromDeal(doc.reference, doc.brief) } : null;
}

// Makes the PDF and stores it as a proposal in the CRM (Deals). No AI is used.
export async function storeProposal(workspaceId: string, leadId: string, spec: ProposalSpec) {
  const q = quote(spec.vendor, spec.modules);
  const pdf = await renderProposal({ ...spec, modules: q.modules });
  const id = await createDeal(workspaceId, {
    kind: 'proposal', leadId, title: `${spec.client.slice(0, 80)}${PROPOSAL_TITLE}`, reference: specReference({ ...spec, modules: q.modules }),
    status: 'draft', baseRupees: q.oneTime.total, gstRatePct: 18, issuedOn: today(),
    brief: [`${q.modules.join(', ')} · ${spec.vendor} vendor`, spec.business ? `Business: ${spec.business}` : '', `One time ₹${q.oneTime.total} or ₹${q.monthly.total} a month, +18% GST`, spec.custom.length ? `Custom: ${spec.custom.join(' | ')}` : '']
      .filter(Boolean).join('\n'),
    milestones: [],
  });
  await attachDealFile(workspaceId, id, pdf, `Shotlin-Proposal-${spec.client.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40) || 'Client'}.pdf`);
  return { id, quote: q };
}

// A private link to the proposal. Earlier proposal links of this lead stop working, so only the newest is open.
export async function proposalLink(workspaceId: string, leadId: string, documentId: string) {
  const older = await db.select({ id: dealDocuments.id }).from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.leadId, leadId), eq(dealDocuments.kind, 'proposal'), like(dealDocuments.title, `%${PROPOSAL_TITLE}`)));
  const others = older.map((row) => row.id).filter((id) => id !== documentId);
  if (others.length) await db.update(shareLinks).set({ revokedAt: new Date() }).where(and(eq(shareLinks.workspaceId, workspaceId), inArray(shareLinks.targetId, others), isNull(shareLinks.revokedAt)));
  const link = await createShareLink(workspaceId, 'agreement', documentId, 'Proposal sent on WhatsApp', 90);
  // The founders' meeting card shows the proposal as sent.
  await db.update(agentMeetings).set({ proposal: 'sent' }).where(eq(agentMeetings.leadId, leadId));
  await db.update(leads).set({ lastActivityAt: new Date() }).where(eq(leads.id, leadId));
  return `${base()}/s/${link.token}`;
}

// Everything at once: store, link and the WhatsApp text for the customer.
export async function makeProposal(workspaceId: string, leadId: string, spec: ProposalSpec, language: 'hinglish' | 'english' | 'bengali' = 'hinglish') {
  const stored = await storeProposal(workspaceId, leadId, spec);
  const url = await proposalLink(workspaceId, leadId, stored.id);
  return { ...stored, url, message: proposalMessage(spec, url, language) };
}
