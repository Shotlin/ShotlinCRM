// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VoiceUsage } from './usage';
import { spokenFrames } from './voice-cache';
import { lookupCallFact } from './call-facts';
import { takeSentences } from './audio';

beforeEach(() => { vi.stubEnv('SARVAM_API_KEY', 'fixture'); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('uses six-second WhatsApp pulses, counts input cache and flags missing bills', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-20'));
  const usage = new VoiceUsage();
  usage.sttSamples = 223 * 16000;
  usage.chatRequests++;
  usage.ttsCharacters = 1800;
  usage.reusedCharacters = 600;
  expect(usage.estimate(223, 'india-outbound').estimatedInr).toBeNull();
  usage.tokens({ prompt_tokens: 20000, prompt_tokens_details: { cached_tokens: 10000 }, completion_tokens: 1000 });
  expect(usage.estimate(223, 'india-outbound')).toMatchObject({
    sttInr: 1.8212, whatsappInr: 1.4763, llmInr: 0.1275, ttsInr: 5.4, audioSavingsInr: 1.8,
  });
  expect(usage.estimate(223, 'inbound').whatsappInr).toBe(0);
  expect(usage.estimate(223, 'other').estimatedInr).toBeNull();
  usage.claudeRequests++;
  expect(usage.estimate(223, 'inbound').estimatedInr).toBeNull();
});

const first = (topic: string) => takeSentences(lookupCallFact(topic, 'हिन्दी')!).sentences[0];
const pcm = () => new Response(new Uint8Array(1920).fill(1), { headers: { 'Content-Type': 'audio/pcm' } });
async function replay(line: string, usage: VoiceUsage) {
  const out = [];
  for await (const batch of spokenFrames(line, new AbortController().signal, usage)) out.push(...batch);
  return out;
}

it('reuses completed static audio only, with voice-specific keys and isolated frames', async () => {
  const usage = new VoiceUsage();
  const fetch = vi.fn(async () => pcm());
  vi.stubGlobal('fetch', fetch);
  const text = first('delivery');
  const frames = await replay(text, usage);
  frames[0][0] = 0;
  expect((await replay(text, usage))[0][0]).toBe(257);
  expect(usage.cacheHits).toBe(1);
  expect(usage.reusedCharacters).toBe(usage.ttsCharacters);
  vi.stubEnv('CALL_VOICE', 'test-voice');
  await replay(text, usage);
  vi.stubEnv('CALL_PACE', '1.27');
  await replay(text, usage);
  await replay('Private customer quote', usage);
  await replay('Private customer quote', usage);
  vi.stubEnv('CALL_AUDIO_CACHE', 'off');
  await replay(text, usage);
  expect(fetch).toHaveBeenCalledTimes(6);
  expect(usage.cacheHits).toBe(1);
});

it('never caches an interrupted phrase', async () => {
  const usage = new VoiceUsage();
  const fetch = vi.fn(async () => pcm());
  vi.stubGlobal('fetch', fetch);
  const text = first('maps');
  const signal = new AbortController();
  const stream = spokenFrames(text, signal.signal, usage);
  await stream.next();
  signal.abort();
  await stream.return(undefined);
  await replay(text, usage);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(usage.cacheHits).toBe(0);
});

it('loads warm clips after restart, detects corruption and never persists a private line', async () => {
  const fs = await import('node:fs/promises');
  const dir = await fs.mkdtemp((await import('node:os')).tmpdir() + '/voice-test-');
  try {
    vi.stubEnv('CALL_AUDIO_CACHE_DIR', dir);
    vi.stubEnv('CALL_TTS_MODEL', 'bulbul:v4-flash');
    vi.stubEnv('CALL_VOICE', 'sunny_enhi_customer');
    const usage = new VoiceUsage();
    const fetch = vi.fn(async () => pcm());
    vi.stubGlobal('fetch', fetch);
    await replay('Customer private line', usage);
    await replay(first('design'), usage);
    const files = await fs.readdir(dir);
    expect(files).toHaveLength(1);
    const retry = async () => {
      vi.resetModules();
      const fresh = await import('./voice-cache');
      for await (const frames of fresh.spokenFrames(first('design'), new AbortController().signal, usage)) expect(frames[0][0]).toBe(257);
    };
    await retry();
    expect(usage.diskHits).toBe(1);
    await fs.writeFile(dir + '/' + files[0], 'broken');
    await retry();
    expect(usage).toMatchObject({ cacheErrors: 1, cacheMisses: 2, cacheBypasses: 1, cacheHits: 1, cacheFills: 2 });
    expect(fetch).toHaveBeenCalledTimes(3);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
