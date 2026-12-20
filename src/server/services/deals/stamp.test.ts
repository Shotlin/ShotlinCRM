// @vitest-environment node
import { deflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { SignField } from './fields';
import { presignCaption, presignPdf } from './stamp';

// A tiny solid PNG, built by hand so the test needs no picture file.
function png(width = 8, height = 4) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const rows = Buffer.concat(Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 4, 0x40)])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

async function blankPdf(pages: number) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) pdf.addPage([595, 842]);
  return Buffer.from(await pdf.save());
}

const pageCount = async (bytes: Buffer) => (await PDFDocument.load(bytes)).getPageCount();
const signer = { name: 'Sayan Mondal', title: 'Proprietor', signedAt: new Date('2026-12-20T06:30:00Z') };
const box = (role: SignField['role'], page = 2): SignField => ({ id: `${role}-main`, role, page, x: 0.55, y: 0.6, w: 0.35, h: 0.08 });

describe('signing for Shotlin before sending', () => {
  it('puts the signature in the Shotlin box and keeps the page count', async () => {
    const base = await blankPdf(2);
    const result = await presignPdf({ base, fields: [box('client'), box('developer')], png: png(), signer, title: 'Website agreement', reference: 'REF-1' });
    expect(result.placement).toBe('boxes');
    expect(result.boxes).toBe(1);
    expect(await pageCount(result.bytes)).toBe(2);
    expect(result.bytes.equals(base)).toBe(false);
  });

  it('adds one signed page at the end when the document has no Shotlin box', async () => {
    const base = await blankPdf(3);
    const result = await presignPdf({ base, fields: [box('client')], png: png(), signer, title: 'Proposal', reference: '' });
    expect(result.placement).toBe('page');
    expect(await pageCount(result.bytes)).toBe(4);
  });

  it('never stamps the client box', async () => {
    const base = await blankPdf(1);
    const onlyClient = await presignPdf({ base, fields: [box('client', 1)], png: png(), signer, title: 'T', reference: '' });
    // With no Shotlin box the original page is left untouched and a page is added instead.
    expect(onlyClient.placement).toBe('page');
  });

  it('says who signed for Shotlin and on which day, in India time', () => {
    expect(presignCaption(signer)).toBe('Signed for Shotlin Digital Product Studio by Sayan Mondal on 20 Dec 2026');
    expect(presignCaption({ ...signer, signedAt: new Date('2026-12-20T20:00:00Z') })).toContain('21 Dec 2026');
  });
});
