import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as fontkit from 'fontkit';
import PDFDocument from 'pdfkit';
import { PDFDocument as PdfLib, StandardFonts, rgb } from 'pdf-lib';
import { MODULE_NAMES, PRICE, deliverables, inr, quote, type Module, type VendorType } from './pricing';

// Shotlin's standard proposal. Fixed pages come from assets/static.pdf (built from source/pages.html);
// the cover, custom features and price page are drawn here, so a proposal costs no AI tokens.
const DIR = path.join(process.cwd(), 'src/server/proposals');
const FONTS = path.join(DIR, 'assets/fonts');
const IMG = path.join(DIR, 'source/img');

// Page order inside static.pdf, the same order as the <section>s in pages.html.
const STATIC = ['ecosystem', 'grocery', 'food', 'shop', 'services', 'medical', 'rides', 'vendor', 'rider-admin', 'pos', 'hosting', 'fees', 'next'] as const;
type StaticPage = (typeof STATIC)[number];

export type ProposalInput = {
  client: string; // person or business the proposal is for
  business?: string; // one line about their business, as they described it
  vendor: VendorType;
  modules: readonly string[];
  custom?: string[]; // extra features they asked for, one line each
  date?: Date;
};

const W = 960, H = 540, M = 34.5;
const NAVY = '#111a33', BLUE = '#2442b8', GREY = '#4a5873', LABEL = '#3c4a63', LINE = '#dfe4ee', TINT = '#e8effd', BG = '#f6f8fd', CARD = '#d9e2f5';

// Text drawn as vector shapes straight from a font file: for the serif line (pdfkit cannot embed this woff2)
// and the ₹ sign (Arimo has none). A stroke makes it bold. Returns the width drawn.
type Shape = { unitsPerEm: number; ascent: number; layout: (text: string) => { glyphs: { path: { toSVG: () => string } }[]; positions: { xAdvance: number }[] } };
const shapes = new Map<string, Shape>();
const shapeFont = (file: string) => {
  if (!shapes.has(file)) shapes.set(file, (fontkit as unknown as { openSync: (f: string) => Shape }).openSync(path.join(FONTS, file)));
  return shapes.get(file) as Shape;
};
function shaped(doc: PDFKit.PDFDocument, file: string, text: string, x: number, top: number, size: number, color: string, bold = 0, tracking = 0) {
  const font = shapeFont(file);
  const scale = size / font.unitsPerEm;
  const run = font.layout(text);
  let pen = 0;
  run.glyphs.forEach((glyph, i) => {
    doc.save().translate(x + pen, top + font.ascent * scale).scale(scale, -scale);
    doc.path(glyph.path.toSVG());
    if (bold) doc.lineWidth(bold / scale).lineJoin('round').fillAndStroke(color, color);
    else doc.fill(color);
    doc.restore();
    pen += run.positions[i].xAdvance * scale + tracking;
  });
  return pen - tracking;
}

const dateText = (date: Date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(date);
const clean = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);

function page(doc: PDFKit.PDFDocument, label: string) {
  doc.addPage({ size: [W, H], margin: 0 });
  doc.rect(0, 0, W, H).fill(BG).rect(0, 0, W, 4.5).fill(BLUE);
  doc.save().roundedRect(M, 17, 25.5, 25.5, 6).clip().image(path.join(IMG, 'logo.png'), M, 17, { width: 25.5 }).restore();
  doc.font('B').fontSize(22.5).fillColor(NAVY).text('shotlin', M + 33, 17.5, { lineBreak: false, characterSpacing: -0.9 });
  doc.fillColor(BLUE).text('.', M + 33 + doc.widthOfString('shotlin', { characterSpacing: -0.9 }) + 4, 17.5, { lineBreak: false });
  doc.font('B').fontSize(9.4).fillColor(LABEL).text(label.toUpperCase(), M, 25, { width: W - 2 * M, align: 'right', characterSpacing: 1 });
  doc.moveTo(M, 54.5).lineTo(W - M, 54.5).lineWidth(0.75).stroke(LINE);
  doc.moveTo(M, H - 34.5).lineTo(W - M, H - 34.5).stroke(LINE);
  doc.font('B').fontSize(9.4).fillColor(LABEL).text('SHOTLIN / PROJECT PROPOSAL', M, H - 23, { lineBreak: false, characterSpacing: 1 });
}

// Rupee amounts: the ₹ sign drawn from Geist, the digits in the given font.
function money(doc: PDFKit.PDFDocument, value: number, x: number, y: number, size: number, font = 'B', color = BLUE) {
  const text = inr(value).slice(1);
  const sign = shaped(doc, 'Geist-Regular.ttf', '₹', x, y - size * 0.05, size, color, font === 'B' ? size * 0.06 : size * 0.015);
  doc.font(font).fontSize(size).fillColor(color).text(text, x + sign + size * 0.08, y, { lineBreak: false });
  return sign + size * 0.08 + doc.widthOfString(text);
}

function phone(doc: PDFKit.PDFDocument, file: string, x: number, y: number, w: number) {
  const h = w * (900 / 430);
  doc.roundedRect(x, y, w, h, w * 0.15).fill('#1b1d22');
  doc.save().roundedRect(x + 5, y + 5, w - 10, h - 10, w * 0.12).clip().image(path.join(IMG, `${file}.jpg`), x + 5, y + 5, { width: w - 10, height: h - 10 }).restore();
}

function cover(doc: PDFKit.PDFDocument, input: ProposalInput, modules: Module[]) {
  const q = quote(input.vendor, modules);
  page(doc, `Commercial proposal · ${input.vendor === 'multi' ? 'Multi vendor' : 'Single vendor'}`);
  const names = modules.map((module) => MODULE_NAMES[module]);
  doc.font('B').fontSize(10).fillColor(BLUE).text(names.join(' · ').toUpperCase(), M, 100, { width: 450, characterSpacing: 1 });
  const titleTop = Math.max(124, doc.y + 10);
  const head = modules.length === 1 ? `Your ${names[0].replace(/ \(.*\)/, '').toLowerCase()} app.` : `${['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][modules.length]} services.`;
  doc.font('B').fontSize(modules.length === 1 && head.length > 22 ? 40 : 50).fillColor(NAVY).text(head, M, titleTop, { width: 470, characterSpacing: -1.8, lineGap: -6 });
  const serifTop = doc.y + 2;
  shaped(doc, 'instrument-serif-latin-400-italic.woff2', modules.length === 1 ? 'Your own brand.' : 'One super app.', M, serifTop, 54, BLUE, 0, -1.2);
  doc.y = serifTop + 62;
  const forLine = `Prepared for ${clean(input.client, 60)}${input.business ? `: ${clean(input.business, 110)}` : ''}.`;
  doc.font('R').fontSize(15.5).fillColor(GREY).text(`${forLine} ${deliverables(input.vendor, modules).replace(/^c/, 'C')}, under your name, logo and colours.`, M, doc.y + 10, { width: 445, lineGap: 3 });
  const top = Math.max(doc.y + 16, 372);
  for (const [i, [title, value, per]] of ([['One-time purchase', q.oneTime.total, ''], ['Subscription', q.monthly.total, ' / month']] as const).entries()) {
    const x = M + i * 225;
    doc.roundedRect(x, top, 217, 64, 9).fill(TINT);
    doc.font('R').fontSize(11.5).fillColor(NAVY).text(title, x + 12, top + 11, { lineBreak: false });
    const used = money(doc, value, x + 12, top + 29, 21);
    if (per) doc.font('R').fontSize(11.5).fillColor(GREY).text(per, x + 14 + used, top + 37, { lineBreak: false });
  }
  doc.font('R').fontSize(9.4).fillColor(GREY).text(`${modules.length} module${modules.length > 1 ? 's' : ''}, ${input.vendor} vendor. Add 18% GST. POS billing included free.`, M, top + 72, { width: 450 });
  // Two demo screens of the chosen modules on the right.
  doc.roundedRect(524, 78, W - M - 524, 422, 16).fill('#eef1f6');
  const shots = [...modules, ...(modules.length === 1 ? (['food'] as Module[]) : [])].slice(0, 2);
  if (modules.length === 1) phone(doc, modules[0], 620, 108, 166);
  else shots.forEach((module, i) => phone(doc, module, 555 + i * 160, 112 + i * 18, 160));
  doc.font('R').fontSize(9.4).fillColor(GREY).text('FullMart customer app · Actual demo screens', 524, 482, { width: W - M - 524, align: 'center' });
}

function custom(doc: PDFKit.PDFDocument, lines: string[]) {
  page(doc, 'Your requirements');
  doc.font('B').fontSize(37).fillColor(NAVY).text('Built around how you work', M, 72, { characterSpacing: -1.3 });
  doc.font('R').fontSize(14).fillColor(GREY).text('Additions you asked for, on top of the standard modules.', M, doc.y + 4);
  let y = doc.y + 18;
  for (const [i, line] of lines.slice(0, 8).entries()) {
    doc.roundedRect(M, y, 30, 24, 12).fill(TINT);
    doc.font('B').fontSize(10).fillColor(BLUE).text(String(i + 1).padStart(2, '0'), M, y + 7, { width: 30, align: 'center' });
    doc.font('R').fontSize(13.5).fillColor(NAVY).text(clean(line, 220), M + 42, y + 4, { width: W - 2 * M - 42, lineGap: 2 });
    y = Math.max(doc.y, y + 24) + 12;
  }
  doc.roundedRect(M, Math.min(y + 4, 420), W - 2 * M, 54, 10).fill(TINT);
  doc.font('B').fontSize(12.5).fillColor(BLUE).text('To agree before development', M + 15, Math.min(y + 4, 420) + 11);
  doc.font('R').fontSize(11.5).fillColor(NAVY).text('We confirm the exact behaviour of each addition with you on a short call. Anything beyond the standard modules is quoted in writing before work starts.', M + 15, doc.y + 3, { width: W - 2 * M - 30 });
}

function prices(doc: PDFKit.PDFDocument, input: ProposalInput, modules: Module[]) {
  const q = quote(input.vendor, modules);
  page(doc, 'Commercial quotation');
  doc.font('B').fontSize(37).fillColor(NAVY).text('Choose a commercial model', M, 72, { characterSpacing: -1.3 });
  doc.font('R').fontSize(14).fillColor(GREY).text(`${modules.map((module) => MODULE_NAMES[module]).join(', ')} · ${input.vendor === 'multi' ? 'multi vendor (many stores)' : 'single vendor (your own store)'}`, M, doc.y + 4, { width: W - 2 * M });
  const first = MODULE_NAMES[modules[0]];
  const cards = [
    { eyebrow: 'Option A / One-time purchase', line: q.oneTime, each: 20_000, per: '', notes: ['Source code and ownership are yours', 'Six months of server hosting from go-live', 'Payment milestones and handover agreed in writing'] },
    { eyebrow: 'Option B / Subscription', line: q.monthly, each: PRICE.extraMonthly, per: ' / month', notes: ['Hosting, code and maintenance managed by Shotlin', 'Included for as long as the subscription is active', 'Billing cycle and support terms agreed in writing'] },
  ];
  const top = 146, w = (W - 2 * M - 16) / 2;
  for (const [i, card] of cards.entries()) {
    const x = M + i * (w + 16);
    doc.roundedRect(x, top, w, 250, 11).lineWidth(0.75).fillAndStroke('#ffffff', CARD);
    doc.font('B').fontSize(9.8).fillColor(BLUE).text(card.eyebrow.toUpperCase(), x + 16, top + 15, { characterSpacing: 1 });
    const used = money(doc, card.line.total, x + 16, top + 34, 30, 'B', NAVY);
    if (card.per) doc.font('R').fontSize(13).fillColor(GREY).text(card.per, x + 18 + used, top + 47, { lineBreak: false });
    const rows: [string, number][] = [[`${first} (${input.vendor} vendor)`, card.line.base]];
    if (q.extraModules) rows.push([`${q.extraModules} extra module${q.extraModules > 1 ? 's' : ''} × ${inr(card.each).slice(1)}`, card.line.extras]);
    rows.push([`GST at 18%`, card.line.gst], [`Total with GST${card.per}`, card.line.withGst]);
    let y = top + 82;
    for (const [j, [label, value]] of rows.entries()) {
      const last = j === rows.length - 1;
      doc.moveTo(x + 16, y - 6).lineTo(x + w - 16, y - 6).lineWidth(0.6).stroke(LINE);
      doc.font(last ? 'B' : 'R').fontSize(11.5).fillColor(last ? NAVY : GREY).text(label, x + 16, y, { width: w - 140, lineBreak: false });
      const amount = inr(value).slice(1);
      doc.font(last ? 'B' : 'R').fontSize(11.5);
      const width = doc.widthOfString(amount);
      doc.font('G').fontSize(11.5);
      money(doc, value, x + w - 16 - width - doc.widthOfString('₹') - 1, y, 11.5, last ? 'B' : 'R', last ? NAVY : GREY);
      y += 24;
    }
    y += 6;
    for (const note of card.notes) {
      doc.circle(x + 20, y + 5.5, 2).fill(BLUE);
      doc.font('R').fontSize(11).fillColor(NAVY).text(note, x + 28, y, { width: w - 44 });
      y += 18;
    }
  }
  doc.roundedRect(M, 410, W - 2 * M, 60, 10).fill(TINT);
  doc.font('B').fontSize(11.5).fillColor(BLUE).text('Included in both options', M + 15, 420);
  doc.font('R').fontSize(11.5).fillColor(NAVY).text(`${deliverables(input.vendor, modules).replace(/^c/, 'C')}. More modules can be added later at the extra-module price.`, M + 15, 437, { width: W - 2 * M - 30 });
}

// The full proposal PDF.
export async function renderProposal(input: ProposalInput): Promise<Buffer> {
  const modules = quote(input.vendor, input.modules).modules;
  const date = input.date ?? new Date();
  const doc = new PDFDocument({ autoFirstPage: false, size: [W, H], margin: 0, info: { Title: `Shotlin proposal for ${clean(input.client, 60)}`, Author: 'Shotlin' } });
  doc.registerFont('R', path.join(FONTS, 'arimo-latin-400-normal.woff'));
  doc.registerFont('B', path.join(FONTS, 'arimo-latin-700-normal.woff'));
  doc.registerFont('G', path.join(FONTS, 'Geist-Regular.ttf'));
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  cover(doc, input, modules);
  const extras = (input.custom ?? []).map((line) => line.trim()).filter(Boolean);
  if (extras.length) custom(doc, extras);
  prices(doc, input, modules);
  doc.end();
  const drawn = await PdfLib.load(await done);

  // Cover, what you get, chosen modules, apps, POS, [custom], prices, terms, next steps.
  const fixed = await PdfLib.load(readFileSync(path.join(DIR, 'assets/static.pdf')));
  const out = await PdfLib.create();
  out.setTitle(`Shotlin proposal for ${clean(input.client, 60)}`);
  out.setAuthor('Shotlin');
  // Each source is copied in one call, so shared images (the logo) are stored once.
  // A single vendor has no vendor app, so its page is left out.
  const want: StaticPage[] = ['ecosystem', ...modules, ...(input.vendor === 'multi' ? (['vendor'] as StaticPage[]) : []), 'rider-admin', 'pos'];
  const tail: StaticPage[] = ['hosting', 'fees', 'next'];
  const fixedPages = await out.copyPages(fixed, [...want, ...tail].map((name) => STATIC.indexOf(name)));
  const drawnPages = await out.copyPages(drawn, drawn.getPageIndices());
  const order = [drawnPages[0], ...fixedPages.slice(0, want.length), ...drawnPages.slice(1), ...fixedPages.slice(want.length)];
  for (const p of order) out.addPage(p);

  // Date and page number in every footer.
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const when = dateText(date);
  out.getPages().forEach((p, i) => {
    const { width } = p.getSize();
    p.drawText(when, { x: width / 2 - bold.widthOfTextAtSize(when, 9.4) / 2, y: 14, size: 9.4, font: bold, color: rgb(0.235, 0.29, 0.388) });
    const n = String(i + 1).padStart(2, '0');
    p.drawText(n, { x: width - M - bold.widthOfTextAtSize(n, 12.5), y: 13.5, size: 12.5, font: bold, color: rgb(0.141, 0.259, 0.722) });
  });
  return Buffer.from(await out.save());
}
