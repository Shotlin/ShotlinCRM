import WebSocket from 'ws';
import { readWav, upsampleTo48 } from './audio';

const key = () => {
  const value = process.env.SARVAM_API_KEY;
  if (!value) throw new Error('SARVAM_API_KEY is not set on the server');
  return value;
};

type ListenerEvents = {
  speechStart: () => void;
  final: (text: string) => void;
  error: (message: string) => void;
};

// Sarvam's realtime speech to text. Its own voice detection decides when the caller has finished.
export class SarvamListener {
  private socket: WebSocket | null = null;
  private pending: Int16Array[] = [];
  private pendingSamples = 0;
  private ready = false;
  private ping: NodeJS.Timeout | null = null;

  constructor(private readonly handlers: ListenerEvents) {}

  async open() {
    const params = new URLSearchParams({
      language_code: process.env.CALL_LANGUAGE ?? 'hi-IN',
      stream_type: 'fast',
      endpointing: 'vad',
      encoding: 'linear16',
      sample_rate: '16000',
      model: process.env.CALL_STT_MODEL ?? 'saaras:v4',
      mode: 'transcribe',
      return_timestamps: 'false',
      silence_duration_ms: process.env.CALL_SILENCE_MS ?? '450',
    });
    const socket = new WebSocket(`wss://api.sarvam.ai/speech-to-text-realtime/ws?${params}`, { headers: { 'API-SUBSCRIPTION-KEY': key() } });
    this.socket = socket;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Sarvam speech to text did not start')), 8_000);
      socket.on('message', (raw) => {
        let message: { event?: string; text?: string; message?: string; code?: string };
        try {
          message = JSON.parse(String(raw));
        } catch {
          return;
        }
        if (message.event === 'session.begin') {
          this.ready = true;
          clearTimeout(timer);
          resolve();
        } else if (message.event === 'vad.speech_start') this.handlers.speechStart();
        else if (message.event === 'transcript.final' && message.text?.trim()) this.handlers.final(message.text.trim());
        else if (message.event === 'error') this.handlers.error(message.message ?? message.code ?? 'speech to text error');
      });
      socket.on('error', (error) => { clearTimeout(timer); reject(error); this.handlers.error(error.message); });
      socket.on('close', (code, reason) => {
        this.ready = false;
        if (code !== 1000) this.handlers.error(`speech to text closed (${code} ${String(reason)})`);
      });
    });
    this.ping = setInterval(() => this.send({ event: 'ping' }), 15_000);
  }

  private send(payload: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(payload));
  }

  // 16 kHz audio, sent on in 50 ms pieces as Sarvam expects.
  write(pcm16: Int16Array) {
    if (!this.ready) return;
    this.pending.push(pcm16);
    this.pendingSamples += pcm16.length;
    if (this.pendingSamples < 800) return;
    const chunk = new Int16Array(this.pendingSamples);
    let at = 0;
    for (const part of this.pending) { chunk.set(part, at); at += part.length; }
    this.pending = [];
    this.pendingSamples = 0;
    this.send({ event: 'audio_input', audio: Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString('base64') });
  }

  close() {
    if (this.ping) clearInterval(this.ping);
    this.send({ event: 'end' });
    this.socket?.close(1000);
    this.socket = null;
  }
}

export const TTS_RATE = 24_000;

// One sentence of Sarvam speech, returned as 48 kHz samples ready for the call.
export async function speak(text: string, signal?: AbortSignal): Promise<Int16Array> {
  const model = process.env.CALL_TTS_MODEL ?? 'bulbul:v3';
  const response = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': key(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      model,
      target_language_code: process.env.CALL_LANGUAGE ?? 'hi-IN',
      speaker: process.env.CALL_VOICE ?? 'shubh',
      speech_sample_rate: TTS_RATE,
      enable_preprocessing: true,
      pace: Number(process.env.CALL_PACE ?? 1.18),
    }),
    signal: signal ?? AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Sarvam voice failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  const body = (await response.json()) as { audios?: string[] };
  const audio = body.audios?.[0];
  if (!audio) throw new Error('Sarvam voice returned no audio');
  const wav = readWav(Buffer.from(audio, 'base64'));
  return upsampleTo48(wav.pcm, wav.rate);
}
