import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../../db/client';
import { clients, dealDocuments, invoiceItems, invoices, leads, payments, projectMilestones, projects } from '../../db/schema';
import { deletePrivateMedia, putPrivateMedia } from '../../storage';
import { gstModelFromRows } from '../invoicing/model';
import { gstOf, shareBp } from './milestones';
import { completionBlocks, type Block } from './content';
import { renderDealPdf, renderStoredDeal } from './render';
import { isDocumentLocked, LOCKED_NOTE } from './signing';
import { applyCompanySignatureQuietly, unsignedKeyOf } from './presign';

const DAY = 86_400_000;
const ymd = (value: Date | null) => (value ? new Date(value.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date');
const atIst = (value: string) => new Date(`${value}T00:00:00+05:30`);
const toPaise = (rupees: number) => Math.round(rupees * 100);

export const milestoneInputSchema = z.object({
  title: z.string().trim().min(1, 'Name every milestone').max(200),
  trigger: z.string().trim().max(600).default(''),
  amountRupees: z.number().positive('Every milestone needs an amount'),
  dueOn: date.nullable().optional(),
});

export const dealInputSchema = z
  .object({
    kind: z.enum(['proposal', 'agreement']),
    clientId: z.string().min(1).nullable().optional(),
    leadId: z.string().min(1).nullable().optional(),
    title: z.string().trim().min(1, 'Give it a title').max(300),
    reference: z.string().trim().max(120).default(''),
    status: z.enum(['draft', 'sent', 'signed', 'declined']).default('draft'),
    baseRupees: z.number().positive('Enter the project cost before GST'),
    gstRatePct: z.number().int().min(0).max(28).default(18),
    issuedOn: date.nullable().optional(),
    signedOn: date.nullable().optional(),
    durationDays: z.number().int().min(1).max(1500).nullable().optional(),
    brief: z.string().trim().max(10_000).default(''),
    sourceDocumentId: z.string().min(1).nullable().optional(),
    // Blocks of a document written in the CRM. Leave out to keep what is there; null means an uploaded PDF.
    content: z
      .array(z.object({ id: z.string().min(1).max(40), type: z.enum(['h1', 'h2', 'p', 'bullets', 'numbered', 'table', 'pagebreak']), text: z.string().max(20_000) }))
      .max(300)
      .nullable()
      .optional(),
    milestones: z.array(milestoneInputSchema).max(12).default([]),
  })
  .superRefine((value, ctx) => {
    if (!value.clientId && !value.leadId) ctx.addIssue({ code: 'custom', path: ['clientId'], message: 'Choose the client or the lead' });
    if (value.milestones.length > 0) {
      const sum = value.milestones.reduce((total, m) => total + toPaise(m.amountRupees), 0);
      if (sum !== toPaise(value.baseRupees)) {
        ctx.addIssue({ code: 'custom', path: ['milestones'], message: 'The milestone amounts must add up to the project cost' });
      }
    }
  });
export type DealInput = z.infer<typeof dealInputSchema>;

const fields = (input: DealInput) => ({
  clientId: input.clientId ?? null,
  leadId: input.leadId ?? null,
  kind: input.kind,
  title: input.title,
  reference: input.reference,
  status: input.status,
  baseAmountMinor: toPaise(input.baseRupees),
  gstRatePct: input.gstRatePct,
  issuedOn: input.issuedOn ? atIst(input.issuedOn) : null,
  signedOn: input.signedOn ? atIst(input.signedOn) : null,
  durationDays: input.durationDays ?? null,
  brief: input.brief,
  sourceDocumentId: input.sourceDocumentId ?? null,
});

const milestoneRows = (workspaceId: string, documentId: string, input: DealInput) =>
  input.milestones.map((m, position) => ({
    id: `milestone-${randomUUID()}`,
    workspaceId,
    documentId,
    position,
    title: m.title,
    trigger: m.trigger,
    shareBp: shareBp(toPaise(m.amountRupees), toPaise(input.baseRupees)),
    baseMinor: toPaise(m.amountRupees),
    dueOn: m.dueOn ? atIst(m.dueOn) : null,
  }));

async function assertParties(workspaceId: string, input: DealInput) {
  if (input.clientId) {
    const [row] = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, input.clientId), eq(clients.workspaceId, workspaceId))).limit(1);
    if (!row) throw new Error('Client not found');
  }
  if (input.leadId) {
    const [row] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.id, input.leadId), eq(leads.workspaceId, workspaceId))).limit(1);
    if (!row) throw new Error('Lead not found');
  }
}

export async function createDeal(workspaceId: string, input: DealInput) {
  await assertParties(workspaceId, input);
  const id = `deal-${randomUUID()}`;
  await db.transaction(async (tx) => {
    await tx.insert(dealDocuments).values({ id, workspaceId, ...fields(input), content: input.content ?? null });
    if (input.milestones.length) await tx.insert(projectMilestones).values(milestoneRows(workspaceId, id, input));
  });
  if (input.content && input.content.length > 0) await regenerateWrittenPdf(workspaceId, id);
  return id;
}

export async function updateDeal(workspaceId: string, id: string, input: DealInput) {
  if (await isDocumentLocked(id)) throw new Error(LOCKED_NOTE);
  await assertParties(workspaceId, input);
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(dealDocuments).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).for('update').limit(1);
    if (!existing) throw new Error('Not found');
    // The status moves on its own while a client is signing, so the form cannot overwrite it.
    const status = existing.status === 'changes_requested' ? existing.status : input.status;
    await tx.update(dealDocuments).set({ ...fields(input), status, kind: existing.kind, ...(input.content !== undefined ? { content: input.content } : {}), updatedAt: new Date() }).where(eq(dealDocuments.id, id));
    // Once a project exists the milestones live on the project and are changed there.
    const [project] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.agreementId, id)).limit(1);
    if (!project) {
      await tx.delete(projectMilestones).where(eq(projectMilestones.documentId, id));
      if (input.milestones.length) await tx.insert(projectMilestones).values(milestoneRows(workspaceId, id, input));
    }
  });
  if (input.content && input.content.length > 0) await regenerateWrittenPdf(workspaceId, id);
}

// A new file starts unsigned; the company signature is added to it afterwards.
const UNSIGNED = { unsignedFileKey: null, companySignedAt: null, companySignedBy: '' } as const;

// Removes a document's old files: the one the client saw and, if Shotlin had signed it, the unsigned one.
async function dropFiles(doc: { fileKey: string | null; unsignedFileKey: string | null }) {
  for (const key of new Set([doc.fileKey, doc.unsignedFileKey])) {
    if (key) await deletePrivateMedia(key).catch(() => undefined);
  }
}

export async function attachDealFile(workspaceId: string, id: string, buffer: Buffer, filename: string) {
  if (await isDocumentLocked(id)) throw new Error(LOCKED_NOTE);
  if (buffer.length === 0 || buffer.length > 25 * 1024 * 1024) throw new Error('The PDF must be under 25 MB');
  if (buffer.subarray(0, 5).toString() !== '%PDF-') throw new Error('Only PDF files can be uploaded');
  const [existing] = await db.select().from(dealDocuments).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).limit(1);
  if (!existing) throw new Error('Not found');
  // The signature boxes stay where they are if the edited PDF has the same number of pages (a text edit usually does).
  let keepFields = false;
  try {
    const { PDFDocument } = await import('pdf-lib');
    const fresh = (await PDFDocument.load(buffer, { updateMetadata: false })).getPageCount();
    const previous = unsignedKeyOf(existing);
    if (previous) {
      const { getPrivateMedia } = await import('../../storage');
      keepFields = (await PDFDocument.load(await getPrivateMedia(previous), { updateMetadata: false })).getPageCount() === fresh;
    }
  } catch {
    keepFields = false;
  }
  // Stored compressed in R2, like every other file.
  const stored = await putPrivateMedia({ workspaceId, buffer, mimeType: 'application/pdf', filename, optimize: 'outgoing' });
  await db.update(dealDocuments).set({ fileKey: stored.objectKey, fileName: filename.slice(-160), fileSize: stored.sizeBytes, content: null, ...UNSIGNED, ...(keepFields ? {} : { signFields: [] }), updatedAt: new Date() }).where(eq(dealDocuments.id, id));
  await dropFiles(existing);
  // Shotlin signs the new file straight away.
  await applyCompanySignatureQuietly(workspaceId, id);
  return stored.sizeBytes;
}

// Builds the PDF from the written blocks and stores it, replacing the previous file.
export async function regenerateWrittenPdf(workspaceId: string, id: string) {
  if (await isDocumentLocked(id)) throw new Error(LOCKED_NOTE);
  const [existing] = await db.select().from(dealDocuments).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).limit(1);
  if (!existing) throw new Error('Not found');
  const { bytes, fields } = await renderStoredDeal(workspaceId, id);
  const name = `${existing.title.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80) || 'Document'}.pdf`;
  const stored = await putPrivateMedia({ workspaceId, buffer: bytes, mimeType: 'application/pdf', filename: name, optimize: 'outgoing' });
  await db.update(dealDocuments).set({ fileKey: stored.objectKey, fileName: name, fileSize: stored.sizeBytes, signFields: fields, ...UNSIGNED, updatedAt: new Date() }).where(eq(dealDocuments.id, id));
  await dropFiles(existing);
  // Shotlin signs the new file straight away.
  await applyCompanySignatureQuietly(workspaceId, id);
}

// The PDF as it would look with the form as it is now, without saving anything.
export async function previewDeal(workspaceId: string, input: DealInput) {
  await assertParties(workspaceId, input);
  const [client] = input.clientId ? await db.select().from(clients).where(and(eq(clients.id, input.clientId), eq(clients.workspaceId, workspaceId))).limit(1) : [];
  const [lead] = input.leadId ? await db.select().from(leads).where(and(eq(leads.id, input.leadId), eq(leads.workspaceId, workspaceId))).limit(1) : [];
  return renderDealPdf({
    kind: input.kind,
    title: input.title,
    reference: input.reference,
    issuedOn: input.issuedOn ? atIst(input.issuedOn) : null,
    durationDays: input.durationDays ?? null,
    baseMinor: toPaise(input.baseRupees),
    gstRatePct: input.gstRatePct,
    brief: input.brief,
    party: {
      name: client?.company || client?.name || lead?.company || lead?.name || 'Client',
      lines: [client?.notes, client?.city, client?.phone, client?.email, lead?.city, lead?.phone].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i),
    },
    milestones: input.milestones.map((m) => ({ title: m.title, trigger: m.trigger, baseMinor: toPaise(m.amountRupees) })),
    blocks: (input.content ?? []) as Block[],
  });
}

export const signFieldsSchema = z.object({
  fields: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        role: z.enum(['client', 'developer']),
        page: z.number().int().min(1).max(500),
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
        w: z.number().min(0.05).max(1),
        h: z.number().min(0.02).max(1),
      }),
    )
    .max(20),
});

// Where the signatures will be stamped on the PDF. Locked once a client has signed.
export async function saveSignFields(workspaceId: string, id: string, fields: z.infer<typeof signFieldsSchema>['fields']) {
  if (await isDocumentLocked(id)) throw new Error(LOCKED_NOTE);
  const result = await db.update(dealDocuments).set({ signFields: fields, updatedAt: new Date() }).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).returning({ id: dealDocuments.id });
  if (result.length === 0) throw new Error('Not found');
  // The Shotlin box may have moved, so the signature goes on again where the boxes are now.
  await applyCompanySignatureQuietly(workspaceId, id);
}

export async function deleteDeal(workspaceId: string, id: string) {
  if (await isDocumentLocked(id)) throw new Error(LOCKED_NOTE);
  const [existing] = await db.select().from(dealDocuments).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).limit(1);
  if (!existing) throw new Error('Not found');
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.agreementId, id)).limit(1);
  if (project) throw new Error('A project was created from this agreement, so it cannot be deleted');
  await db.delete(dealDocuments).where(eq(dealDocuments.id, id));
  await dropFiles(existing);
}

export async function listDeals(workspaceId: string) {
  const rows = await db
    .select({ doc: dealDocuments, client: clients.name, clientCompany: clients.company, lead: leads.name })
    .from(dealDocuments)
    .leftJoin(clients, eq(clients.id, dealDocuments.clientId))
    .leftJoin(leads, eq(leads.id, dealDocuments.leadId))
    .where(eq(dealDocuments.workspaceId, workspaceId))
    .orderBy(desc(dealDocuments.createdAt));
  const ids = rows.map((row) => row.doc.id);
  const projectRows = ids.length ? await db.select({ id: projects.id, agreementId: projects.agreementId }).from(projects).where(inArray(projects.agreementId, ids)) : [];
  return rows.map(({ doc, client, clientCompany, lead }) => ({
    id: doc.id,
    kind: doc.kind,
    title: doc.title,
    reference: doc.reference,
    status: doc.status,
    party: clientCompany || client || lead || '',
    isLead: !doc.clientId && Boolean(doc.leadId),
    baseAmountMinor: doc.baseAmountMinor,
    gstRatePct: doc.gstRatePct,
    totalMinor: doc.baseAmountMinor + gstOf(doc.baseAmountMinor, doc.gstRatePct),
    hasFile: Boolean(doc.fileKey),
    projectId: projectRows.find((p) => p.agreementId === doc.id)?.id ?? null,
    issuedOn: doc.issuedOn?.toISOString() ?? null,
    createdAt: doc.createdAt.toISOString(),
  }));
}

export async function getDeal(workspaceId: string, id: string) {
  const [doc] = await db.select().from(dealDocuments).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).limit(1);
  if (!doc) return null;
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.agreementId, id)).limit(1);
  const rows = await db
    .select()
    .from(projectMilestones)
    .where(project ? eq(projectMilestones.projectId, project.id) : eq(projectMilestones.documentId, id))
    .orderBy(asc(projectMilestones.position));
  return {
    id: doc.id,
    kind: doc.kind as 'proposal' | 'agreement',
    clientId: doc.clientId,
    leadId: doc.leadId,
    title: doc.title,
    reference: doc.reference,
    status: doc.status,
    baseAmountMinor: doc.baseAmountMinor,
    gstRatePct: doc.gstRatePct,
    issuedOn: ymd(doc.issuedOn),
    signedOn: ymd(doc.signedOn),
    durationDays: doc.durationDays,
    brief: doc.brief,
    reviewNote: doc.reviewNote,
    content: doc.content ?? null,
    signFields: doc.signFields ?? [],
    fileName: doc.fileName,
    fileSize: doc.fileSize,
    hasFile: Boolean(doc.fileKey),
    companySignedAt: doc.companySignedAt?.toISOString() ?? null,
    companySignedBy: doc.companySignedBy,
    sourceDocumentId: doc.sourceDocumentId,
    projectId: project?.id ?? null,
    milestones: rows.map((m) => ({ id: m.id, title: m.title, trigger: m.trigger, baseMinor: m.baseMinor, dueOn: ymd(m.dueOn) })),
  };
}

export async function getDealFileKey(workspaceId: string, id: string) {
  const [doc] = await db.select({ key: dealDocuments.fileKey, name: dealDocuments.fileName }).from(dealDocuments).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).limit(1);
  return doc?.key ? { key: doc.key, name: doc.name ?? 'document.pdf' } : null;
}

// Turns a signed agreement into a project. The payment milestones move across with it.
export async function createProjectFromAgreement(workspaceId: string, id: string, startsOn: string) {
  return db.transaction(async (tx) => {
    const [doc] = await tx.select().from(dealDocuments).where(and(eq(dealDocuments.id, id), eq(dealDocuments.workspaceId, workspaceId))).for('update').limit(1);
    if (!doc) throw new Error('Not found');
    if (doc.kind !== 'agreement') throw new Error('Only an agreement can start a project. Make an agreement from this proposal first.');
    const [existing] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.agreementId, id)).limit(1);
    if (existing) throw new Error('A project already exists for this agreement');

    // A project belongs to a client. If the agreement is still with a lead, the lead becomes a client now.
    let clientId = doc.clientId;
    if (!clientId && doc.leadId) {
      const [lead] = await tx.select().from(leads).where(and(eq(leads.id, doc.leadId), eq(leads.workspaceId, workspaceId))).limit(1);
      if (!lead) throw new Error('Lead not found');
      clientId = lead.clientId ?? `client-${randomUUID()}`;
      if (!lead.clientId) {
        await tx.insert(clients).values({ id: clientId, workspaceId, name: lead.name, company: lead.company || lead.name, email: lead.email, phone: lead.phone, city: lead.city });
        await tx.update(leads).set({ clientId }).where(eq(leads.id, lead.id));
      }
      await tx.update(dealDocuments).set({ clientId }).where(eq(dealDocuments.id, id));
    }
    if (!clientId) throw new Error('Choose a client or lead for this agreement first');

    const starts = atIst(startsOn);
    const projectId = `project-${randomUUID()}`;
    await tx.insert(projects).values({
      id: projectId,
      workspaceId,
      clientId,
      leadId: doc.leadId,
      agreementId: id,
      title: doc.title,
      status: 'active',
      brief: doc.brief,
      startsAt: starts,
      dueAt: new Date(starts.getTime() + (doc.durationDays ?? 60) * DAY),
    });
    await tx.update(projectMilestones).set({ projectId }).where(eq(projectMilestones.documentId, id));
    return projectId;
  });
}

// ---------------------------------------------------------------- projects

export const projectPatchSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  status: z.enum(['active', 'on_hold', 'completed', 'cancelled']).optional(),
  brief: z.string().max(10_000).optional(),
  startsOn: date.nullable().optional(),
  dueOn: date.optional(),
  roadmap: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        title: z.string().trim().min(1).max(200),
        detail: z.string().trim().max(1000).default(''),
        dueOn: date.nullable().default(null),
        status: z.enum(['planned', 'in_progress', 'done']).default('planned'),
      }),
    )
    .max(40)
    .optional(),
});

export const milestonePatchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  trigger: z.string().trim().max(600).optional(),
  dueOn: date.nullable().optional(),
  status: z.enum(['planned', 'in_progress', 'delivered', 'accepted']).optional(),
});

export async function updateProject(workspaceId: string, id: string, patch: z.infer<typeof projectPatchSchema>) {
  const set: Partial<typeof projects.$inferInsert> = { updatedAt: new Date() };
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.status !== undefined) {
    set.status = patch.status;
    set.completedAt = patch.status === 'completed' ? new Date() : null;
  }
  if (patch.brief !== undefined) set.brief = patch.brief;
  if (patch.startsOn !== undefined) set.startsAt = patch.startsOn ? atIst(patch.startsOn) : null;
  if (patch.dueOn !== undefined) set.dueAt = atIst(patch.dueOn);
  if (patch.roadmap !== undefined) set.roadmap = patch.roadmap;
  const result = await db.update(projects).set(set).where(and(eq(projects.id, id), eq(projects.workspaceId, workspaceId))).returning({ id: projects.id });
  if (result.length === 0) throw new Error('Project not found');
}

// Creates the final handover record from the real project data. It is a normal
// signable agreement document, but is linked back to the project and therefore
// cannot get lost amongst unrelated agreements.
export async function createProjectCompletionDocument(
  workspaceId: string,
  projectId: string,
  uploaded?: { buffer: Buffer; filename: string },
) {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new Error('Project not found');
  if (project.completionDocumentId) return project.completionDocumentId;

  const milestones = await db.select().from(projectMilestones).where(eq(projectMilestones.projectId, projectId)).orderBy(asc(projectMilestones.position));
  if (milestones.length > 0 && milestones.some((m) => m.status !== 'delivered' && m.status !== 'accepted')) {
    throw new Error('Mark every project milestone as delivered or accepted before preparing the final delivery sign-off');
  }
  const [client] = await db.select().from(clients).where(and(eq(clients.id, project.clientId), eq(clients.workspaceId, workspaceId))).limit(1);
  if (!client) throw new Error('Client not found');
  const [agreement] = project.agreementId
    ? await db.select({ baseAmountMinor: dealDocuments.baseAmountMinor, gstRatePct: dealDocuments.gstRatePct }).from(dealDocuments).where(eq(dealDocuments.id, project.agreementId)).limit(1)
    : [];
  const id = `deal-${randomUUID()}`;
  const clientName = client.company || client.name;
  const blocks = completionBlocks({
    projectTitle: project.title,
    clientName,
    brief: project.brief,
    deliverables: [...project.roadmap.filter((r) => r.status === 'done').map((r) => r.title), ...milestones.map((m) => m.title)],
  });
  await db.transaction(async (tx) => {
    await tx.insert(dealDocuments).values({
      id,
      workspaceId,
      clientId: client.id,
      kind: 'agreement',
      title: `Project completion & delivery acceptance — ${project.title}`.slice(0, 300),
      reference: `Completion record · ${project.title}`.slice(0, 120),
      status: 'draft',
      baseAmountMinor: agreement?.baseAmountMinor ?? milestones.reduce((sum, m) => sum + m.baseMinor, 0),
      gstRatePct: agreement?.gstRatePct ?? 18,
      issuedOn: new Date(),
      brief: project.brief,
      // Keep the standard written record when no file is provided. When the owner
      // supplies their own final delivery agreement, that PDF is the source of truth.
      content: uploaded ? null : blocks,
      sourceDocumentId: project.agreementId ?? null,
    });
    await tx.update(projects).set({ completionDocumentId: id, updatedAt: new Date() }).where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
  });
  if (uploaded) await attachDealFile(workspaceId, id, uploaded.buffer, uploaded.filename);
  else await regenerateWrittenPdf(workspaceId, id);
  return id;
}

export async function updateMilestone(workspaceId: string, projectId: string, milestoneId: string, patch: z.infer<typeof milestonePatchSchema>) {
  const set: Partial<typeof projectMilestones.$inferInsert> = {};
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.trigger !== undefined) set.trigger = patch.trigger;
  if (patch.dueOn !== undefined) set.dueOn = patch.dueOn ? atIst(patch.dueOn) : null;
  if (patch.status !== undefined) set.status = patch.status;
  if (Object.keys(set).length === 0) return;
  const result = await db
    .update(projectMilestones)
    .set(set)
    .where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.projectId, projectId), eq(projectMilestones.workspaceId, workspaceId)))
    .returning({ id: projectMilestones.id });
  if (result.length === 0) throw new Error('Milestone not found');
}

export const additionalChargeSchema = z.object({
  title: z.string().trim().min(1, 'Say what the extra work is').max(300),
  trigger: z.string().trim().max(600).default(''),
  amountRupees: z.number().positive('Enter the amount before GST'),
  dueOn: date.nullable().optional(),
  status: z.enum(['planned', 'in_progress', 'delivered', 'accepted']).default('planned'),
});

// Extra work on top of the agreement, billed as its own milestone after the agreed ones.
export async function addAdditionalCharge(workspaceId: string, projectId: string, input: z.infer<typeof additionalChargeSchema>) {
  const [project] = await db.select({ id: projects.id, agreementId: projects.agreementId }).from(projects).where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId))).limit(1);
  if (!project) throw new Error('Project not found');
  const existing = await db.select().from(projectMilestones).where(eq(projectMilestones.projectId, projectId));
  const agreedBase = existing.filter((m) => m.kind === 'agreed').reduce((sum, m) => sum + m.baseMinor, 0);
  const id = `milestone-${randomUUID()}`;
  await db.insert(projectMilestones).values({
    id,
    workspaceId,
    projectId,
    position: existing.reduce((max, m) => Math.max(max, m.position), -1) + 1,
    kind: 'additional',
    title: input.title,
    trigger: input.trigger,
    shareBp: shareBp(toPaise(input.amountRupees), agreedBase),
    baseMinor: toPaise(input.amountRupees),
    dueOn: input.dueOn ? atIst(input.dueOn) : null,
    status: input.status,
  });
  return id;
}

export async function removeAdditionalCharge(workspaceId: string, projectId: string, milestoneId: string) {
  const [row] = await db.select().from(projectMilestones).where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.projectId, projectId), eq(projectMilestones.workspaceId, workspaceId))).limit(1);
  if (!row) throw new Error('Not found');
  if (row.kind !== 'additional') throw new Error('Only an additional charge can be removed');
  if (row.invoiceId) throw new Error('An invoice was raised for this, so it cannot be removed');
  await db.delete(projectMilestones).where(eq(projectMilestones.id, milestoneId));
}

export async function linkMilestoneInvoice(workspaceId: string, milestoneId: string, invoiceId: string) {
  await db
    .update(projectMilestones)
    .set({ invoiceId })
    .where(and(eq(projectMilestones.id, milestoneId), eq(projectMilestones.workspaceId, workspaceId), sql`${projectMilestones.invoiceId} is null`));
}

export async function listProjectsWithProgress(workspaceId: string) {
  const rows = await db
    .select({ project: projects, client: clients.name, company: clients.company })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(eq(projects.workspaceId, workspaceId))
    .orderBy(desc(projects.createdAt));
  const ms = rows.length
    ? await db.select().from(projectMilestones).where(inArray(projectMilestones.projectId, rows.map((r) => r.project.id)))
    : [];
  return rows.map(({ project, client, company }) => {
    const mine = ms.filter((m) => m.projectId === project.id);
    return {
      id: project.id,
      clientId: project.clientId,
      title: project.title,
      status: project.status,
      client: company || client,
      startsOn: ymd(project.startsAt),
      dueOn: ymd(project.dueAt),
      milestonesTotal: mine.length,
      milestonesAccepted: mine.filter((m) => m.status === 'accepted').length,
      totalMinor: mine.reduce((sum, m) => sum + m.baseMinor, 0),
      invoicedMinor: mine.filter((m) => m.invoiceId).reduce((sum, m) => sum + m.baseMinor, 0),
    };
  });
}

export async function getProjectDetail(workspaceId: string, id: string) {
  const [row] = await db
    .select({ project: projects, client: clients })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(and(eq(projects.id, id), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  if (!row) return null;
  const { project, client } = row;
  const ms = await db.select().from(projectMilestones).where(eq(projectMilestones.projectId, id)).orderBy(asc(projectMilestones.position));
  const invoiceIds = ms.map((m) => m.invoiceId).filter((value): value is string => Boolean(value));
  const invoiceRows = invoiceIds.length ? await db.select().from(invoices).where(inArray(invoices.id, invoiceIds)) : [];
  const items = invoiceIds.length ? await db.select().from(invoiceItems).where(inArray(invoiceItems.invoiceId, invoiceIds)) : [];
  const paid = invoiceIds.length
    ? await db.select({ invoiceId: payments.invoiceId, total: sql<number>`sum(${payments.amountMinor})::bigint` }).from(payments).where(inArray(payments.invoiceId, invoiceIds)).groupBy(payments.invoiceId)
    : [];
  const [agreement] = project.agreementId
    ? await db.select({ id: dealDocuments.id, title: dealDocuments.title, gstRatePct: dealDocuments.gstRatePct, hasFile: sql<boolean>`${dealDocuments.fileKey} is not null` }).from(dealDocuments).where(eq(dealDocuments.id, project.agreementId)).limit(1)
    : [];
  const [completion] = project.completionDocumentId
    ? await db.select({ id: dealDocuments.id, title: dealDocuments.title, status: dealDocuments.status }).from(dealDocuments).where(and(eq(dealDocuments.id, project.completionDocumentId), eq(dealDocuments.workspaceId, workspaceId))).limit(1)
    : [];
  const rate = agreement?.gstRatePct ?? 18;
  return {
    id: project.id,
    title: project.title,
    status: project.status,
    brief: project.brief,
    startsOn: ymd(project.startsAt),
    dueOn: ymd(project.dueAt),
    roadmap: project.roadmap,
    client: { id: client.id, name: client.name, company: client.company },
    agreement: agreement ? { id: agreement.id, title: agreement.title, hasFile: agreement.hasFile } : null,
    completion: completion ?? null,
    gstRatePct: rate,
    milestones: ms.map((m, index) => {
      const invoice = invoiceRows.find((i) => i.id === m.invoiceId);
      const received = Number(paid.find((p) => p.invoiceId === m.invoiceId)?.total ?? 0);
      const built = invoice ? gstModelFromRows(invoice, items.filter((i) => i.invoiceId === invoice.id), received) : null;
      return {
        id: m.id,
        index,
        kind: m.kind as 'agreed' | 'additional',
        title: m.title,
        trigger: m.trigger,
        baseMinor: m.baseMinor,
        grossMinor: m.baseMinor + gstOf(m.baseMinor, rate),
        dueOn: ymd(m.dueOn),
        status: m.status,
        invoice: invoice
          ? { id: invoice.id, number: invoice.number, status: built?.model.paymentStatus ?? invoice.status, cancelled: Boolean(invoice.cancelledAt), receivedMinor: received }
          : null,
      };
    }),
  };
}
