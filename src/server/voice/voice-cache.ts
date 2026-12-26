import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FRAME_SAMPLES, takeSentences } from './audio';
import { factTopics, lookupCallFact } from './call-facts';
import { deferredAgreement, deferredProposal, noAddress } from './documents';
import { streamSpeech } from './sarvam';
import { forSpeech } from './speech-text';
import type { VoiceUsage } from './usage';

// Only fixed public speech can cross call boundaries. Match the exact final
// pronunciation, including punctuation. Never key on caller text or CRM fields.
export const intro = 'नमस्ते, मैं Shotlin का कॉलिंग मेंबर अर्जुन बोल रहा हूँ।';
export const notice = 'Quality के लिए ये call record हो रही है।';
export const inboundQuestion = 'किस चीज़ में मदद चाहिए?';
export const practiceQuestion = 'आप अपनी दुकान के बारे में थोड़ा बताएँगे?';
const normalize = (line: string) => forSpeech(line).normalize('NFC').replace(/\s+/gu, ' ').trim();
const approved = new Set<string>();
export const commonPhrases = new Set<string>();
function approve(line: string, warm: boolean) {
  const { sentences, rest } = takeSentences(line);
  for (const part of [...sentences, rest.trim()].filter(Boolean)) {
    approved.add(normalize(part));
    if (warm) commonPhrases.add(part);
  }
}
for (const line of [intro, notice, inboundQuestion, practiceQuestion, noAddress, deferredProposal, deferredAgreement,
  'आवाज़ आ रही है।', 'आप क्या बेचते हैं?', 'आपको एक दुकान के लिए app चाहिए या कई दुकानों के लिए?']) approve(line, true);
for (const topic of factTopics) {
  for (const lang of ['हिंदी', 'English']) {
    for (const [sent, test] of [[false, false], [true, false], [false, true]]) {
      const line = lookupCallFact(topic, lang, sent, test);
      if (line) approve(line, lang === 'हिंदी');
    }
  }
}

const cache = new Map<string, Buffer>();
const limit = 24 * 1024 * 1024;
const frameBytes = FRAME_SAMPLES * 2;
const maxPhrase = 20 * 48000 * 2;
let used = 0;
function remember(key: string, pcm: Buffer) {
  if (cache.has(key)) return;
  for (const [oldKey, entry] of cache) {
    if (used + pcm.length <= limit) break;
    cache.delete(oldKey);
    used -= entry.length;
  }
  cache.set(key, pcm);
  used += pcm.length;
}

const digest = (pcm: Buffer) => createHash('sha256').update(pcm).digest();
async function readClip(path: string, usage?: VoiceUsage) {
  try {
    const data = await readFile(path);
    const pcm = data.subarray(32);
    if (pcm.length && pcm.length <= maxPhrase && pcm.length % frameBytes === 0 && digest(pcm).equals(data.subarray(0, 32))) return pcm;
    if (usage) usage.cacheErrors++;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT' && usage) usage.cacheErrors++;
  }
}
async function saveClip(path: string, pcm: Buffer, usage?: VoiceUsage) {
  const temp = path + '.' + randomUUID();
  try {
    await writeFile(temp, Buffer.concat([digest(pcm), pcm]), { mode: 0o600, flag: 'wx' });
    await rename(temp, path);
  } catch {
    if (usage) usage.cacheErrors++;
    await unlink(temp).catch(() => undefined);
  }
}

export async function* spokenFrames(line: string, signal: AbortSignal, usage?: VoiceUsage) {
  signal.throwIfAborted();
  const text = normalize(line);
  const chars = Array.from(text).length;
  const env = process.env;
  const key = approved.has(text) && env.CALL_AUDIO_CACHE !== 'off' ?
    createHash('sha256').update(JSON.stringify(['pcm48-v1', env.CALL_TTS_MODEL ?? 'bulbul:v3', env.CALL_VOICE ?? 'advait',
      env.CALL_LANGUAGE ?? 'hi-IN', env.CALL_PACE, env.CALL_TTS_TEMPERATURE, text])).digest('hex') : null;
  const path = key && env.CALL_AUDIO_CACHE_DIR ? join(env.CALL_AUDIO_CACHE_DIR, key + '.pcm') : null;
  if (key) {
    let hit = cache.get(key);
    if (hit) { cache.delete(key); used -= hit.length; }
    else if (path) {
      hit = await readClip(path, usage);
      signal.throwIfAborted();
      if (hit && usage) usage.diskHits++;
    }
    if (hit) {
      remember(key, hit);
      if (usage) { usage.cacheHits++; usage.reusedCharacters += chars; }
      const copy = Uint8Array.from(hit);
      const frames = [];
      for (let at = 0; at < copy.length; at += frameBytes) frames.push(new Int16Array(copy.buffer, at, FRAME_SAMPLES));
      yield frames;
      return;
    }
    if (usage) usage.cacheMisses++;
  } else if (usage) usage.cacheBypasses++;

  if (usage) { usage.ttsRequests++; usage.ttsCharacters += chars; }
  const frames: Buffer[] = [];
  let bytes = 0;
  for await (const batch of streamSpeech(text, signal)) {
    signal.throwIfAborted();
    if (key && bytes <= maxPhrase) {
      for (const frame of batch) { frames.push(Buffer.from(new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength))); bytes += frame.byteLength; }
    }
    yield batch;
  }
  if (!key || signal.aborted || !bytes || bytes > maxPhrase || cache.has(key)) return;
  const pcm = Buffer.concat(frames);
  remember(key, pcm);
  if (usage) usage.cacheFills++;
  if (path) await saveClip(path, pcm, usage);
}
