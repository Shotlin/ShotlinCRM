import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client';
import { dealDocuments, workspaces } from '../../db/schema';
import { deletePrivateMedia, getPrivateMedia, putPrivateMedia } from '../../storage';
import { presignPdf } from './stamp';

// Shotlin signs first. Every agreement and proposal carries the company signature before the client sees it,
// so the client always signs a document Shotlin has already signed.
//
// The file the client sees (fileKey) is the signed copy. The same document without the signature is kept
// (unsignedFileKey), so the signature can be put on again when the boxes move or switched off cleanly.

const OPEN = ['draft', 'sent', 'changes_requested'];

export type PresignResult =
  | { state: 'signed'; signedAt: Date; placement: 'boxes' | 'page' }
  | { state: 'removed' }
  | { state: 'off' | 'no_signature' | 'no_file' | 'closed' | 'busy' };

export async function applyCompanySignature(workspaceId: string, documentId: string): Promise<PresignResult> {
  const [doc] = await db.select().from(dealDocuments).where(and(eq(dealDocuments.id, documentId), eq(dealDocuments.workspaceId, workspaceId))).limit(1);
  if (!doc || !doc.fileKey) return { state: 'no_file' };
  // Once the client has signed, the file is theirs too and is never changed here.
  if (!OPEN.includes(doc.status)) return { state: 'closed' };
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  const baseKey = doc.unsignedFileKey ?? doc.fileKey;
  const name = workspace?.signatoryName.trim() ?? '';
  const ready = Boolean(workspace?.signatureKey) && name.length >= 2;

  if (!workspace?.autoSignDocuments || !ready) {
    // Switched off (or the signature was taken away): go back to the unsigned document.
    if (!doc.unsignedFileKey) return { state: workspace?.autoSignDocuments === false ? 'off' : 'no_signature' };
    const updated = await db
      .update(dealDocuments)
      .set({ fileKey: baseKey, unsignedFileKey: null, companySignedAt: null, companySignedBy: '', updatedAt: new Date() })
      .where(and(eq(dealDocuments.id, doc.id), eq(dealDocuments.fileKey, doc.fileKey), inArray(dealDocuments.status, OPEN)))
      .returning({ id: dealDocuments.id });
    if (updated.length === 0) return { state: 'busy' };
    await deletePrivateMedia(doc.fileKey).catch(() => undefined);
    return { state: 'removed' };
  }

  const [png, base] = await Promise.all([getPrivateMedia(workspace.signatureKey as string), getPrivateMedia(baseKey)]);
  const signedAt = new Date();
  const signer = { name, title: workspace.signatoryTitle.trim(), signedAt };
  const { bytes, placement } = await presignPdf({ base, fields: doc.signFields ?? [], png, signer, title: doc.title, reference: doc.reference });
  const fileName = doc.fileName ?? 'document.pdf';
  const stored = await putPrivateMedia({ workspaceId, buffer: bytes, mimeType: 'application/pdf', filename: fileName, optimize: false });
  const updated = await db
    .update(dealDocuments)
    .set({ fileKey: stored.objectKey, fileSize: stored.sizeBytes, unsignedFileKey: baseKey, companySignedAt: signedAt, companySignedBy: name, updatedAt: new Date() })
    .where(and(eq(dealDocuments.id, doc.id), eq(dealDocuments.fileKey, doc.fileKey), inArray(dealDocuments.status, OPEN)))
    .returning({ id: dealDocuments.id });
  if (updated.length === 0) {
    // The document changed underneath us (signed, replaced or signed again at the same moment).
    await deletePrivateMedia(stored.objectKey).catch(() => undefined);
    return { state: 'busy' };
  }
  // The earlier signed copy is replaced; the unsigned document stays.
  if (doc.fileKey !== baseKey) await deletePrivateMedia(doc.fileKey).catch(() => undefined);
  return { state: 'signed', signedAt, placement };
}

// Generating or saving a document should not fail because the signature could not be added.
// The signing panel shows whether it went on, and sending the link tries again.
export async function applyCompanySignatureQuietly(workspaceId: string, documentId: string) {
  try {
    return await applyCompanySignature(workspaceId, documentId);
  } catch (error) {
    console.error('Could not add the company signature', documentId, error);
    return null;
  }
}

// Signs every draft again, for example after the signature picture changes or the setting is switched.
// Documents already with a client are left as they are, so nothing changes under someone who is reading.
export async function refreshDrafts(workspaceId: string) {
  const rows = await db
    .select({ id: dealDocuments.id })
    .from(dealDocuments)
    .where(and(eq(dealDocuments.workspaceId, workspaceId), eq(dealDocuments.status, 'draft')));
  for (const row of rows) await applyCompanySignatureQuietly(workspaceId, row.id);
}

// Before a document goes to a client: sign it if it is not signed yet. One that is already signed keeps its signature and time.
export async function ensureCompanySignature(workspaceId: string, documentId: string) {
  const [doc] = await db.select({ signedAt: dealDocuments.companySignedAt }).from(dealDocuments).where(and(eq(dealDocuments.id, documentId), eq(dealDocuments.workspaceId, workspaceId))).limit(1);
  if (!doc || doc.signedAt) return null;
  return applyCompanySignature(workspaceId, documentId);
}

// The document without Shotlin's signature, for code that needs to compare against what was uploaded.
export const unsignedKeyOf = (doc: { fileKey: string | null; unsignedFileKey: string | null }) => doc.unsignedFileKey ?? doc.fileKey;
