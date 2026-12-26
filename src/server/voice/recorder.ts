import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { leadNotes, leads, messageMedia } from '../db/schema';
import { sendManualMessage } from '../services/messages/send';
import { mediaKindFor, putPrivateMedia } from '../storage';
import { getPublisher } from '../realtime';
import { adminPhones } from '../agent/alert';

// Both sides of a call, each on its own continuous track at 16 kHz, mixed into one clear file afterwards.
// A piece of audio goes where the clock says, but never on top of the piece before it in the same track:
// network jitter would otherwise overlap pieces (crackle) or leave tiny holes (clicks).
const RATE = 16_000;
const MAX_SECONDS = 20 * 60;

class Track {
  private chunks: { at: number; pcm: Int16Array }[] = [];
  private cursor = 0;

  add(at: number, pcm: Int16Array) {
    // Slightly early: carry on right after the last piece. A real pause: start at the clock time.
    const place = at - this.cursor > RATE / 5 ? at : this.cursor;
    if (place >= MAX_SECONDS * RATE) return;
    this.chunks.push({ at: place, pcm });
    this.cursor = place + pcm.length;
  }

  get end() {
    return this.cursor;
  }

  into(mix: Float32Array, gain: number) {
    for (const { at, pcm } of this.chunks) for (let i = 0; i < pcm.length && at + i < mix.length; i += 1) mix[at + i] += pcm[i] * gain;
  }
}

export class CallRecorder {
  private start = 0;
  private caller = new Track();
  private agent = new Track();

  begin() {
    if (!this.start) this.start = Date.now();
  }

  private now() {
    return Math.round(((Date.now() - this.start) / 1000) * RATE);
  }

  // What the other person said (16 kHz).
  heard(pcm: Int16Array) {
    if (this.start) this.caller.add(this.now(), pcm);
  }

  // What we said (16 kHz).
  spoke(pcm: Int16Array) {
    if (this.start) this.agent.add(this.now(), pcm);
  }

  get seconds() {
    return this.start ? (Date.now() - this.start) / 1000 : 0;
  }

  // The mixed recording as a WAV file, levelled to a steady loudness, or null when nothing was recorded.
  wav(): Buffer | null {
    const length = Math.min(MAX_SECONDS * RATE, Math.max(this.caller.end, this.agent.end));
    if (!length) return null;
    const mix = new Float32Array(length);
    this.caller.into(mix, 1);
    this.agent.into(mix, 0.8);
    let peak = 1;
    for (let i = 0; i < length; i += 1) peak = Math.max(peak, Math.abs(mix[i]));
    // Peak at about -1 dB, never boosting quiet calls more than 4 times (that would only raise the hiss).
    const gain = Math.min(4, (0.89 * 32_767) / peak);
    const data = Buffer.alloc(length * 2);
    for (let i = 0; i < length; i += 1) data.writeInt16LE(Math.max(-32_768, Math.min(32_767, Math.round(mix[i] * gain))), i * 2);
    const header = Buffer.alloc(44);
    header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
    header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
    header.writeUInt32LE(RATE, 24); header.writeUInt32LE(RATE * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
    header.write('data', 36); header.writeUInt32LE(data.length, 40);
    return Buffer.concat([header, data]);
  }
}

// WAV to a small MP3 that WhatsApp plays as audio.
function toMp3(wav: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'wav', '-i', 'pipe:0', '-ac', '1', '-af', 'highpass=f=80,lowpass=f=7600', '-codec:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3', 'pipe:1']);
    const out: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg failed (${code})`))));
    child.stdin.on('error', reject);
    child.stdin.end(wav);
  });
}

type Report = { callId: string; mediaId: string; leadId: string; seconds: number; digestKey?: string };
const backlog = (workspace: string, owner: string) => `shotlin:voice:recordings:${workspace}:${owner}`;

// Keep only private media references while the owner's WhatsApp window is closed.
// Delivery keys are stable across reconnects and concurrent flushes.
export async function flushRecordings(workspaceId: string, founder: { id: string; phone: string }) {
  if (!adminPhones().includes(founder.phone)) return;
  const redis = getPublisher();
  const queue = backlog(workspaceId, founder.id);
  const waiting = await redis.hgetall(queue);
  for (const [id, raw] of Object.entries(waiting)) {
    const entry: Report = JSON.parse(raw);
    const key = `agent:recording:${entry.callId}:${founder.phone}`;
    const dest = { workspaceId, leadId: founder.id };
    try {
      if (entry.digestKey) {
        // New summaries share the owner's requested digest. Never release audio
        // if the matching summary arrived after the owner's current reply.
        const { pool } = await import('../db/client');
        const batch = await pool.query(
          'select batch_key from owner_updates where workspace_id=$1 and lead_id=$2 and event_key=$3',
          [workspaceId, founder.id, entry.digestKey],
        );
        if (batch.rowCount && !batch.rows[0].batch_key) continue;
        if (!batch.rowCount) entry.digestKey = undefined;
      }
      if (!entry.digestKey) {
        // Legacy recordings still have a separate message key.
        const [customer] = await db.select({ name: leads.name, phone: leads.phone }).from(leads)
          .where(and(eq(leads.workspaceId, workspaceId), eq(leads.id, entry.leadId))).limit(1);
        if (!customer) continue;
        const body = await callSummary(workspaceId, entry, customer);
        await sendManualMessage({ ...dest, clientIdempotencyKey: key + ':text', body });
      }
      await sendManualMessage({ ...dest, clientIdempotencyKey: key + ':audio', mediaId: entry.mediaId });
      await redis.hdel(queue, id);
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('24-hour')) throw error;
      // Keep the recording in the backlog until a real inbound message.
      return;
    }
  }
}

async function callSummary(workspaceId: string, entry: Report, customer: { name: string; phone: string }) {
  const [note] = await db.select({ body: leadNotes.body }).from(leadNotes)
    .where(and(eq(leadNotes.workspaceId, workspaceId), eq(leadNotes.leadId, entry.leadId), eq(leadNotes.id, `voice-${entry.callId}`))).limit(1);
  const summary = (note?.body.split('\nTranscript:')[0] ?? '').trim().slice(0, 1100);
  return `🎧 Call with ${customer.name} (${customer.phone}) · ${entry.seconds}s\n\n${summary || 'No summary available.'}\n\nhttps://crm.shotlin.in/inbox?leadId=${entry.leadId}`;
}

export async function sendRecording(input: { workspaceId: string; callId: string; leadId: string; name: string; phone: string; wav: Buffer; seconds: number }) {
  const mp3 = await toMp3(input.wav);
  const stored = await putPrivateMedia({ workspaceId: input.workspaceId, buffer: mp3, mimeType: 'audio/mpeg', filename: `call-${input.phone.replace(/\D/g, '')}.mp3`, optimize: false });
  const redis = getPublisher();
  for (const phone of adminPhones()) {
    if (process.env.CALL_REPORT_PHONE && phone !== process.env.CALL_REPORT_PHONE) continue;
    const [founder] = await db.select({ id: leads.id, phone: leads.phone }).from(leads).where(and(eq(leads.workspaceId, input.workspaceId), eq(leads.phone, phone))).limit(1);
    if (!founder || founder.id === input.leadId) continue;
    const mediaId = randomUUID();
    await db.insert(messageMedia).values({ id: mediaId, workspaceId: input.workspaceId, objectKey: stored.objectKey, mimeType: stored.mimeType, mediaKind: mediaKindFor(stored.mimeType), filename: `call-${input.phone.replace(/\D/g, '')}.mp3`, sizeBytes: stored.sizeBytes, checksum: stored.checksum });
    const queue = backlog(input.workspaceId, founder.id);
    const digestKey = `agent:recording:${input.callId}:${phone}:text`;
    const report: Report = { callId: input.callId, leadId: input.leadId, mediaId, seconds: input.seconds, digestKey };
    const { queueOwnerUpdate, notifyOwnerOnce } = await import('../agent/owner-updates');
    if (!await redis.hsetnx(queue, input.callId, JSON.stringify(report))) continue;
    try {
      const body = await callSummary(input.workspaceId, report, input);
      await queueOwnerUpdate({ workspaceId: input.workspaceId, leadId: founder.id, body, clientIdempotencyKey: digestKey });
    } catch {
      await notifyOwnerOnce(input.workspaceId, founder.id).catch(() => console.warn('[voice] recording pending'));
    }
  }
}
