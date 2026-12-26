// @vitest-environment node
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SarvamListener, streamSpeech } from './sarvam';
import { upsampleTo48 } from './audio';
import { Playback } from './playback';

const sockets: EventEmitter[] = [];
const send = vi.fn();
vi.mock('ws', () => ({ default: class extends EventEmitter {
  static OPEN = 1;
  readyState = 1;
  send = send;
  constructor() { super(); sockets.push(this); }
  close() {}
} }));

beforeEach(() => { vi.stubEnv('SARVAM_API_KEY', 'test'); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('forwards the first 20 ms, rejects a phantom final, and commits a real utterance only once', async () => {
  const events = { speechStart: vi.fn(), partial: vi.fn(), discarded: vi.fn(), final: vi.fn(), error: vi.fn() };
  const listener = new SarvamListener(events);
  const opening = listener.open();
  const emit = (event: string, data = {}) => sockets.at(-1)!.emit('message', JSON.stringify({ event, ...data }));
  emit('session.begin');
  await opening;
  try {
    listener.write(new Int16Array(320));
    expect(Buffer.from(JSON.parse(send.mock.calls[0][0]).audio, 'base64')).toHaveLength(640);
    emit('vad.speech_start');
    listener.write(new Int16Array(3200));
    emit('vad.speech_end');
    emit('transcript.final', { text: 'send the proposal', utterance_idx: 0 });
    expect(events.discarded).toHaveBeenCalledOnce();
    emit('vad.speech_start');
    listener.write(Int16Array.from({ length: 4800 }, (_, i) => 900 * Math.sin(i / 10)));
    emit('transcript.partial', { text: 'मेरी दुकान' });
    expect(events.partial).toHaveBeenCalledWith('मेरी दुकान', 300);
    expect(events.final).not.toHaveBeenCalled();
    emit('vad.speech_end');
    const final = { text: 'मेरी दो दुकानें हैं', utterance_idx: 1, start_s: 0.22, end_s: 0.52 };
    emit('transcript.final', final);
    emit('transcript.final', final);
    expect(events.final).toHaveBeenCalledExactlyOnceWith(final.text, expect.any(Number));
  } finally { listener.close(); }
});

const pcmResponse = (body: BodyInit) => new Response(body, { headers: { 'Content-Type': 'audio/pcm' } });
it('plays before EOF and resamples across odd PCM splits without clicks or insertions', async () => {
  const input = Int16Array.from({ length: 1440 }, (_, i) => Math.sin(i * 0.3) * 4000);
  const bytes = new Uint8Array(input.buffer);
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(controller) { source = controller; } });
  vi.stubGlobal('fetch', vi.fn(async () => pcmResponse(body)));
  const voice = streamSpeech('नमस्ते', new AbortController().signal);
  source.enqueue(bytes.slice(0, 1001));
  const first = await voice.next();
  expect(first.value).toHaveLength(1);
  source.enqueue(bytes.slice(1001, 1997));
  source.enqueue(bytes.slice(1997));
  source.close();
  const frames: Int16Array[] = first.done ? [] : first.value;
  for await (const batch of voice) frames.push(...batch);
  expect(frames.flatMap((f) => Array.from(f))).toEqual(Array.from(upsampleTo48(input, 24000)));
});

it('prefetches with bounded lookahead, plays in order and excludes unsent phrases from history', async () => {
  let release!: (value: Response) => void;
  const first = new Promise<Response>((resolve) => { release = resolve; });
  const second = pcmResponse(new Uint8Array(960).fill(2));
  const fetch = vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce(second);
  vi.stubGlobal('fetch', fetch);
  const sent: (() => void)[] = [];
  const order: number[] = [];
  const audio = new Playback(new AbortController().signal, (frames, mark) => {
    order.push(frames[0][0]);
    sent.push(mark);
  });
  audio.add('First.');
  audio.add('Second.');
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  expect(order).toEqual([]);
  release(pcmResponse(new Uint8Array(960).fill(1)));
  await audio.finish();
  expect(order).toEqual([257, 514]);
  sent[0]();
  expect(audio.spoken).toBe('First.');
  expect(audio.complete).toBe(false);
  sent[1]();
  expect(audio.complete).toBe(true);
});

it('never restarts a failed stream after playback has begun', async () => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { source = c; } });
  const fetch = vi.fn(async () => pcmResponse(body));
  vi.stubGlobal('fetch', fetch);
  const voice = streamSpeech('test', new AbortController().signal);
  source.enqueue(new Uint8Array(1100));
  await voice.next();
  source.error(new Error('disconnected'));
  await expect(voice.next()).rejects.toThrow('disconnected');
  expect(fetch).toHaveBeenCalledOnce();
});

it('cancels unsynthesized speech when interrupted with a long queue', async () => {
  const fetch = vi.fn(async () => pcmResponse(new Uint8Array(960 * 160).fill(1)));
  vi.stubGlobal('fetch', fetch);
  const controller = new AbortController();
  const audio = new Playback(controller.signal, () => {});
  audio.add('Long first sentence.');
  audio.add('Do not bill this sentence.');
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  controller.abort();
  await audio.finish();
  expect(fetch).toHaveBeenCalledOnce();
  expect(audio.complete).toBe(false);
});

it('removes only long silent spans and aligns subsequent VAD evidence to sent samples', async () => {
  vi.stubEnv('CALL_TRIM_SILENCE', 'on');
  send.mockClear();
  const events = { speechStart: vi.fn(), discarded: vi.fn(), final: vi.fn(), error: vi.fn() };
  const listener = new SarvamListener(events);
  const opening = listener.open();
  const emit = (event: string, data = {}) => sockets.at(-1)!.emit('message', JSON.stringify({ event, ...data }));
  emit('session.begin');
  await opening;
  try {
    listener.write(new Int16Array(16000 * 5));
    expect(send).toHaveBeenCalledTimes(32);
    listener.write(Int16Array.from({ length: 4800 }, (_, i) => 900 * Math.sin(i / 10)));
    emit('vad.speech_start');
    listener.write(new Int16Array(16000));
    emit('vad.speech_end');
    emit('transcript.final', { text: 'जी बताइए', utterance_idx: 0, start_s: 0.64, end_s: 0.94 });
    expect(events.final).toHaveBeenCalledExactlyOnceWith('जी बताइए', expect.any(Number));
    expect(send).toHaveBeenCalledTimes(32 + 15 + 50);
  } finally { listener.close(); }
});
