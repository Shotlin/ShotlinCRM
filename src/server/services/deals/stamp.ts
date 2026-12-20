import { readFileSync } from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { PDFDocument as LibDocument, StandardFonts, rgb } from 'pdf-lib';
import { SUPPLIER } from '../invoicing/supplier';
import type { SignField } from './fields';

// Drawing signatures onto a PDF. Nothing here touches the database, so it can be tested on its own.

const FONT_DIR = path.join(process.cwd(), 'src/server/services/invoicing/assets/fonts');
const IST = 'Asia/Kolkata';

export const shortDate = (date: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric' }).format(date);
const longStamp = (date: Date) =>
  `${new Intl.DateTimeFormat('en-GB', { timeZone: IST, day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(date)} IST`;

// Puts the signature picture inside each box that was placed for it, with a one-line note under it.
// Without any boxes the document is returned unchanged.
export async function stampSignatures(original: Buffer, fields: SignField[], png: Buffer | null, caption: string): Promise<Buffer> {
  if (fields.length === 0) return original;
  const pdf = await LibDocument.load(original, { updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const image = png ? await pdf.embedPng(png) : null;
  const note = caption.replace(/[^\x20-\x7E]/g, '?');
  for (const field of fields) {
    if (field.page > pdf.getPageCount()) continue;
    const page = pdf.getPage(field.page - 1);
    const { width, height } = page.getSize();
    const boxX = field.x * width;
    const boxW = field.w * width;
    const boxH = field.h * height;
    const boxY = height - (field.y + field.h) * height;
    const captionH = 10;
    if (image) {
      const ratio = Math.min(boxW / image.width, Math.max(boxH - captionH, 8) / image.height);
      page.drawImage(image, { x: boxX, y: boxY + captionH, width: image.width * ratio, height: image.height * ratio });
    }
    page.drawText(note, { x: boxX, y: boxY + 2, size: 6.5, font, color: rgb(0.43, 0.45, 0.5), maxWidth: boxW });
  }
  return Buffer.from(await pdf.save({ useObjectStreams: true }));
}

// Adds extra pages to the end of the document.
export async function appendPages(original: Buffer, extra: Buffer): Promise<Buffer> {
  const target = await LibDocument.load(original, { updateMetadata: false });
  const addition = await LibDocument.load(extra);
  const pages = await target.copyPages(addition, addition.getPageIndices());
  for (const page of pages) target.addPage(page);
  return Buffer.from(await target.save({ useObjectStreams: true }));
}

export type CompanySigner = { name: string; title: string; signedAt: Date };

export const presignCaption = (signer: CompanySigner) => `Signed for ${SUPPLIER.name} by ${signer.name} on ${shortDate(signer.signedAt)}`;

// A document with no Shotlin box (an uploaded proposal, for example) gets this one page at the end instead,
// so it still goes out signed by Shotlin.
export async function renderIssuedPage(input: { title: string; reference: string; signer: CompanySigner; png: Buffer }): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 54, bottom: 54, left: 54, right: 54 }, info: { Title: `Signed by ${SUPPLIER.name} - ${input.title}`, Author: SUPPLIER.name } });
  doc.registerFont('R', readFileSync(path.join(FONT_DIR, 'arimo-latin-400-normal.woff')));
  doc.registerFont('B', readFileSync(path.join(FONT_DIR, 'arimo-latin-700-normal.woff')));
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - 108;
  doc.font('B').fontSize(9).fillColor('#707070').text('SHOTLIN DIGITAL PRODUCT STUDIO', { characterSpacing: 1.2 });
  doc.moveDown(0.6).font('B').fontSize(20).fillColor('#111827').text('SIGNED BY SHOTLIN');
  doc.moveDown(0.3).font('R').fontSize(11).fillColor('#464646').text(input.title);
  if (input.reference) doc.fontSize(9.5).fillColor('#707070').text(`Reference: ${input.reference}`);
  doc.moveDown(0.8).moveTo(54, doc.y).lineTo(54 + width, doc.y).lineWidth(0.8).strokeColor('#E2E8F0').stroke();
  doc.moveDown(1).font('R').fontSize(10.5).fillColor('#111827').text(
    `${SUPPLIER.name} issues this document and signs it below. The client's acceptance is recorded separately when they sign.`,
    { width, lineGap: 3 },
  );

  doc.moveDown(1.4);
  const top = doc.y;
  doc.roundedRect(54, top, width, 150, 6).lineWidth(0.8).strokeColor('#D5D6D1').stroke();
  try {
    doc.image(input.png, 70, top + 14, { fit: [width - 32, 90] });
  } catch {
    // A damaged picture must not stop the page being written.
  }
  doc.moveTo(70, top + 112).lineTo(54 + width - 16, top + 112).lineWidth(0.6).strokeColor('#9CA3AF').stroke();
  doc.font('B').fontSize(11).fillColor('#111827').text(input.signer.name, 70, top + 119, { width: width - 32 });
  if (input.signer.title) doc.font('R').fontSize(9.5).fillColor('#464646').text(input.signer.title, 70, top + 135, { width: width - 32 });
  doc.font('B').fontSize(8.5).fillColor('#707070').text('SIGNED ON', 54, top + 168, { characterSpacing: 0.6 });
  doc.font('R').fontSize(9.5).fillColor('#111827').text(longStamp(input.signer.signedAt), 54, doc.y + 1, { width });
  doc.end();
  return done;
}

// Signs a document for Shotlin before it goes to the client: the signature goes in every Shotlin box,
// or, when the document has none, on one page added at the end.
export async function presignPdf(input: { base: Buffer; fields: SignField[]; png: Buffer; signer: CompanySigner; title: string; reference: string }) {
  const boxes = input.fields.filter((field) => field.role === 'developer');
  if (boxes.length > 0) {
    return { bytes: await stampSignatures(input.base, boxes, input.png, presignCaption(input.signer)), placement: 'boxes' as const, boxes: boxes.length };
  }
  const page = await renderIssuedPage({ title: input.title, reference: input.reference, signer: input.signer, png: input.png });
  return { bytes: await appendPages(input.base, page), placement: 'page' as const, boxes: 0 };
}
