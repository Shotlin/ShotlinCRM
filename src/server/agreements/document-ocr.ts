import { receipt } from '../payments/proof';
import { personalLines } from './identity';
import { request } from 'node:http';
import { z } from 'zod';
import { GSTIN_PATTERN } from '../services/invoicing/validate';

const result = z.object({
  pages: z.array(z.array(z.object({ text: z.string().max(300), score: z.number().min(0).max(1) })).max(300)).min(1).max(2),
  ms: z.number().nonnegative(),
});
type File = { bytes: Buffer; mime: string };
export type Reading = z.infer<typeof result>;

// The final GSTIN character is a base-36 check digit. This detects transcription
// errors only. It says nothing about registration status or signing authority.
export function validGstin(value: string) {
  if (!GSTIN_PATTERN.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const n = parseInt(value[i], 36) * (1 + (i % 2));
    sum += Math.floor(n / 36) + n % 36;
  }
  return (36 - sum % 36) % 36 === parseInt(value[14], 36);
}

export function readDocument(file: File): Promise<Reading> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('Local document reader unavailable'));
    const req = request({
      socketPath: '/opt/shotlin-crm/ocr-ipc/ocr.sock', method: 'POST', path: '/read',
      headers: { 'Content-Type': file.mime, 'Content-Length': file.bytes.length },
      signal: AbortSignal.timeout(55000), agent: false,
    }, (response) => {
      if (response.statusCode !== 200) {
        response.resume();
        return fail();
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('error', fail);
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 1_500_000) response.destroy(new Error('Invalid response'));
        else chunks.push(chunk);
      });
      response.on('end', () => {
        try {
          resolve(result.parse(JSON.parse(Buffer.concat(chunks).toString())));
        } catch { fail(); }
      });
    });
    req.on('error', fail);
    req.end(file.bytes);
  });
}

export function gstEvidence(readings: Reading[]) {
  const numbers = new Map<string, number>();
  let certificate = false;
  for (const page of readings.flatMap(r => r.pages)) {
    for (const { text, score } of page) {
      if (/\bGSTIN\b|GST identification|goods and services tax|GST registration/i.test(text)) certificate = true;
      const compact = text.toUpperCase().replace(/[\s:-]/g, '');
      for (const match of compact.matchAll(/\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]/g)) {
        const n = match[0];
        numbers.set(n, Math.max(score, numbers.get(n) ?? 0));
      }
    }
  }
  return { numbers, certificate };
}

// Only keep registration candidates, never the page text or document bytes.
// An attachment ID is immutable and scoped to its workspace and conversation.
type Registration = Reading & { personal: string[] | null; payment: ReturnType<typeof receipt> };
const recent = new Map<string, Promise<Registration>>();
export function readRegistration(workspace: string, lead: string, id: string, file: File) {
  const key = JSON.stringify([workspace, lead, id]);
  const hit = recent.get(key);
  if (hit) return hit;
  const work = readDocument(file).then(r => {
    const { numbers, certificate } = gstEvidence([r]);
    const lines = Array.from(numbers, ([text, score]) => ({ text, score }));
    if (certificate) lines.push({ text: 'GSTIN', score: 1 });
    const payment = receipt(r);
    const personal = payment || certificate || numbers.size ? null : personalLines(r);
    if (personal) recent.delete(key);
    return { pages: [lines], ms: r.ms, personal, payment };
  });
  if (recent.size < 64) {
    recent.set(key, work);
    const expire = () => { if (recent.get(key) === work) recent.delete(key); };
    setTimeout(expire, 10 * 60_000).unref();
    void work.catch(expire);
  }
  return work;
}

export function checkDocumentNumber(readings: Reading[], extracted: string) {
  const { numbers, certificate } = gstEvidence(readings);
  const valid = [...numbers.keys()].filter(validGstin);
  if (!numbers.size && !certificate && !extracted) return { ok: true, gstin: '' };
  // Never invent a correction, overwrite a conflicting number or assume an
  // unreadable GST certificate means the business has no tax registration.
  if (valid.length !== 1 || numbers.size !== 1 || (numbers.get(valid[0]) ?? 0) < 0.93 ||
      (extracted && extracted !== valid[0]) || !readings.length) return { ok: false, gstin: '' };
  return { ok: true, gstin: valid[0] };
}
