import {suppressed} from '../agent/restrictions';
import { lastReply, requireOpen } from '../services/messages/window-policy';
import { isWindowOpen } from '../services/conversations/window';
// The automatic payment reply: branded QR, a Pay button with the amount, and our details. No AI involved.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { and, asc, desc, eq, inArray, isNull, like, ne, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { conversations, dealDocuments, invoices, leads, messages, payments, projectMilestones } from '../db/schema';
import { cloudSendPayButton } from '../integrations/whatsapp/send';
import { publishChange } from '../realtime';
import { loadGstInvoice } from '../services/invoicing/issue';
import { inr } from '../proposals/pricing';
import { payToken, type PayRequest } from './link';

const site = () => process.env.PUBLIC_SITE_URL || 'https://crm.shotlin.in';

// What they owe: the newest unpaid invoice, else the advance for their newest proposal, else nothing.
export async function amountsFor(workspaceId: string, leadId: string): Promise<PayRequest['o']> {
  const rows = await db.select({ id: invoices.id, issued: invoices.issuedAt }).from(invoices)
    .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.leadId, leadId), isNull(invoices.cancelledAt), ne(invoices.status, 'draft')))
    .orderBy(desc(invoices.issuedAt)).limit(3);
  for (const row of rows) {
    const found = await loadGstInvoice(workspaceId, row.id).catch(() => null);
    if (!found) continue;
    const [paid] = await db.select({ sum: sql<number>`coalesce(sum(${payments.amountMinor}), 0)` }).from(payments).where(eq(payments.invoiceId, row.id));
    const due = Math.round((found.totals.grandMinor - Number(paid?.sum ?? 0)) / 100);
    if (due > 0) return [{ l: 'Invoice amount due', a: due }];
  }
  // Never fall back to a previously settled advance as an open balance.
  // A signed FullMart agreement: its first payment step, with GST.
  const [agreement] = await db.select({ id: dealDocuments.id, created: dealDocuments.createdAt, gst: dealDocuments.gstRatePct }).from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.leadId, leadId), eq(dealDocuments.kind, 'agreement'), like(dealDocuments.title, '% · FullMart agreement'), inArray(dealDocuments.status, ['client_signed', 'signed'])))
    .orderBy(desc(dealDocuments.createdAt)).limit(1);
  if (agreement) {
    if (rows[0]?.issued && rows[0].issued >= agreement.created) return [];
    const [first] = await db.select({ title: projectMilestones.title, baseMinor: projectMilestones.baseMinor }).from(projectMilestones)
      .where(eq(projectMilestones.documentId, agreement.id)).orderBy(asc(projectMilestones.position)).limit(1);
    if (first) return [{ l: first.title, a: Math.round((first.baseMinor * (100 + agreement.gst)) / 10_000) }];
  }
  if (agreement || rows.length) return [];
  const [deal] = await db.select({ brief: dealDocuments.brief }).from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.leadId, leadId), eq(dealDocuments.kind, 'proposal')))
    .orderBy(desc(dealDocuments.createdAt)).limit(1);
  // Written by our own proposal maker: "One time ₹X or ₹Y a month, +18% GST".
  const found = deal?.brief.match(/One time ₹(\d+) or ₹(\d+) a month/);
  if (!found) return [];
  const withGst = (value: number) => Math.round(value * 1.18);
  return [
    { l: 'Monthly plan: 50% advance', a: withGst(Number(found[2]) / 2) },
    { l: 'One time plan: 20% advance', a: withGst(Number(found[1]) / 5) },
  ];
}

export function paymentText(options: PayRequest['o']) {
  const bank = process.env.PAYMENT_BANK_ACCOUNT && process.env.PAYMENT_BANK_IFSC
    ? `\n\n*Bank transfer*\nName: ${process.env.PAYMENT_BANK_NAME || 'Shotlin'}\nA/C: ${process.env.PAYMENT_BANK_ACCOUNT}\nIFSC: ${process.env.PAYMENT_BANK_IFSC}` : '';
  const amounts = options.length ? `\n\n${options.map((option) => `${option.l}: *${inr(option.a)}* (incl. GST)`).join('\n')}` : '';
  return `*Payment to Shotlin*${amounts}\n\nQR scan kijiye ya neeche "Pay now" dabaiye.\nUPI: ${process.env.PAYMENT_UPI_ID}${bank}\n\nPayment ke baad screenshot yahin bhej dijiye, receipt hum bhej denge 🙏`;
}

// A deal has closed (signed, or a clear yes after a proposal). One payment message a day, only with an amount.
export async function sendClosingPayment(workspaceId: string, leadId: string): Promise<boolean> {
  const [latest] = await db.select({ status: dealDocuments.status, kind: dealDocuments.kind }).from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.leadId, leadId), inArray(dealDocuments.kind, ['agreement', 'proposal'])))
    .orderBy(desc(dealDocuments.createdAt)).limit(1);
  if (latest?.kind !== 'agreement' || !['client_signed', 'signed'].includes(latest.status)) return false;
  if (!(await amountsFor(workspaceId, leadId)).length) return false;
  return sendPaymentRequest(workspaceId, leadId, `agent:pay:close:${leadId}:${new Date().toISOString().slice(0, 10)}`);
}

// Returns false when payments are not set up, so the normal reply goes instead.
export async function sendPaymentRequest(workspaceId: string, leadId: string, key: string): Promise<boolean> {
  if (!process.env.PAYMENT_UPI_ID) return false;
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.workspaceId, workspaceId))).limit(1);
  const [conversation] = await db.select({ id: conversations.id }).from(conversations).where(eq(conversations.leadId, leadId)).limit(1);
  if (!lead || !conversation || suppressed(lead) || (key.startsWith('agent:') && lead.tags.includes('agent-off'))) return false;
  const [sent] = await db.select({ id: messages.id }).from(messages).where(eq(messages.clientIdempotencyKey, key)).limit(1);
  if (sent) return true;
  if (!isWindowOpen((await lastReply(workspaceId,leadId))?.at)) return false;
  const options = await amountsFor(workspaceId, leadId);
  const url = `${site()}/pay/${payToken({ n: lead.name.startsWith('+') ? '' : lead.name.slice(0, 60), o: options })}`;
  const body = paymentText(options);
  const providerMessageId = await cloudSendPayButton(lead.phone, { image: await readFile(path.join(process.cwd(), 'public', 'payment', 'shotlin-upi-qr.jpg')), body, button: 'Pay now', url }, async () => {
    const [current] = await db.select().from(leads).where(and(eq(leads.id,leadId),eq(leads.workspaceId,workspaceId))).limit(1);
    if(!current || current.phone!==lead.phone || suppressed(current) || (key.startsWith('agent:') && current.tags.includes('agent-off')))throw Error('Contact restricted');
    await requireOpen(workspaceId,leadId);
  });
  await db.insert(messages).values({ id: randomUUID(), workspaceId, leadId, conversationId: conversation.id, direction: 'outbound', kind: 'text', body: `${body}\n\n[QR image + Pay now button] ${url}`, providerMessageId, clientIdempotencyKey: key, source: 'whatsapp', state: 'sent', sentAt: new Date() }).onConflictDoNothing();
  await publishChange(workspaceId, 'message.sent', leadId);
  return true;
}
