import type { VoiceUsage } from './usage';
import WebSocket from 'ws';
import { Foreground } from './listening';
import { levelSpeech, readWav, toFrames, upsampleTo48 } from './audio';

const key = () => {
  const value = process.env.SARVAM_API_KEY;
  if (!value) throw new Error('SARVAM_API_KEY is not set on the server');
  return value;
};

type ListenerEvents = {
  speechStart: () => void;
  partial?: (text: string, foregroundMs: number) => void;
  discarded?: () => void;
  final: (text: string, lastVoiceAt: number) => void;
  error: (message: string) => void;
};

// Sarvam's realtime speech to text. Its own voice detection decides when the caller has finished.
export class SarvamListener {
  private socket: WebSocket | null = null;
  private foreground = new Foreground();
  private start: number | null = null;
  private endedAt?: number;
  private lastFinal = -1;
  private ready = false;
  private silence = 0;
  private readonly trimSilence = process.env.CALL_TRIM_SILENCE === 'on';
  private readonly tailSamples = 16 * Math.max(640, Number(process.env.CALL_SILENCE_MS ?? 340) + 300);
  private ping: NodeJS.Timeout | null = null;

  constructor(private readonly handlers: ListenerEvents, private readonly usage?: VoiceUsage) {}

  async open() {
    const params = new URLSearchParams({
      language_code: process.env.CALL_LANGUAGE ?? 'hi-IN',
      stream_type: 'fast',
      endpointing: 'vad',
      encoding: 'linear16',
      sample_rate: '16000',
      model: process.env.CALL_STT_MODEL ?? 'saaras:v4',
      mode: process.env.CALL_STT_MODE ?? 'codemix',
      return_timestamps: 'true',
      threshold: process.env.CALL_VAD_THRESHOLD ?? '0.55',
      min_speech_duration_ms: process.env.CALL_MIN_SPEECH_MS ?? '200',
      silence_duration_ms: process.env.CALL_SILENCE_MS ?? '340',
    });
    if (params.get('model') === 'saaras:v4') {
      params.set('keyterms', JSON.stringify(['Shotlin', 'FullMart', 'Dealkr', 'Ola Maps', 'Hostinger', 'DLT', 'POS']));
    }
    const socket = new WebSocket(`wss://api.sarvam.ai/speech-to-text-realtime/ws?${params}`, { headers: { 'API-SUBSCRIPTION-KEY': key() } });
    this.socket = socket;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Sarvam speech to text did not start')), 8_000);
      socket.on('message', (raw) => {
        if (socket !== this.socket) return;
        let message: { utterance_idx?: number; start_s?: number; end_s?: number; event?: string; text?: string; message?: string; code?: string };
        try {
          message = JSON.parse(String(raw));
        } catch {
          return;
        }
        if (message.event === 'session.begin') {
          this.ready = true;
          clearTimeout(timer);
          resolve();
        } else if (message.event === 'vad.speech_start') {
          this.start = this.foreground.position - 550;
          this.endedAt = undefined;
          this.handlers.speechStart();
        } else if (message.event === 'vad.speech_end') {
          this.endedAt = this.foreground.position;
        } else if (message.event === 'transcript.partial' && this.start !== null && message.text?.trim()) {
          this.handlers.partial?.(message.text.trim(), this.foreground.inspect(this.start).ms);
        } else if (message.event === 'transcript.final') {
          if (message.utterance_idx != null) {
            if (message.utterance_idx <= this.lastFinal) return;
            this.lastFinal = message.utterance_idx;
          }
          const start = message.start_s != null ? message.start_s * 1000 : this.start;
          const end = message.end_s != null ? message.end_s * 1000 : this.endedAt;
          this.start = null;
          const evidence = this.foreground.inspect(start ?? this.foreground.position, end, true);
          if (evidence.ms >= 100 && message.text?.trim()) this.handlers.final(message.text.trim(), evidence.last);
          else this.handlers.discarded?.();
        } else if (message.event === 'error') {
          const detail = message.message ?? message.code ?? 'speech to text error';
          if (!this.ready) { clearTimeout(timer); reject(new Error(detail)); }
          this.handlers.error(detail);
        }
      });
      socket.on('error', (error) => { clearTimeout(timer); reject(error); this.handlers.error(error.message); });
      socket.on('close', (code, reason) => {
        clearTimeout(timer);
        if (!this.ready) reject(new Error(`Speech to text closed during startup (${code})`));
        this.ready = false;
        if (this.ping) clearInterval(this.ping);
        if (code !== 1000) this.handlers.error(`speech to text closed (${code} ${String(reason)})`);
      });
    });
    this.ping = setInterval(() => this.send({ event: 'ping' }), 15_000);
  }

  private send(payload: object) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(payload));
    return true;
  }

  // Forward each WhatsApp frame immediately. Split larger phone-bridge packets too.
  write(pcm16: Int16Array) {
    if (!this.ready) return;
    for (let at = 0; at < pcm16.length; at += 320) {
      const chunk = this.foreground.audio(pcm16.subarray(at, at + 320), this.start !== null && this.endedAt == null);
      // Keep listening locally during playback. Only skip all-zero frames
      // after a full VAD tail, never a soft consonant or an active utterance.
      if (this.trimSilence) {
        this.silence = chunk.some((x) => x !== 0) ? 0 : this.silence + chunk.length;
        if (this.silence > this.tailSamples && this.start === null) {
          this.foreground.skipSilence(chunk.length);
          if (this.usage) this.usage.skippedSilenceSamples += chunk.length;
          continue;
        }
      }
      const sent = this.send({ event: 'audio_input', audio: Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString('base64') });
      if (sent && this.usage) this.usage.sttSamples += chunk.length;
    }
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
      speaker: process.env.CALL_VOICE ?? 'advait',
      speech_sample_rate: TTS_RATE,
      enable_preprocessing: true,
      pace: Number(process.env.CALL_PACE ?? 1.12),
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Sarvam voice failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  const body = (await response.json()) as { audios?: string[] };
  const audio = body.audios?.[0];
  if (!audio) throw new Error('Sarvam voice returned no audio');
  const wav = readWav(Buffer.from(audio, 'base64'));
  return upsampleTo48(wav.pcm, wav.rate);
}

// PCM chunks can end mid-sample. Carry the resampling filter's 16 samples of context
// across reads and pad only the last RTP frame of the phrase.
export async function* streamSpeech(text: string, signal: AbortSignal): AsyncGenerator<Int16Array[]> {
  let started = false;
  try {
    const response = await fetch('https://api.sarvam.ai/text-to-speech/stream', {
      method: 'POST',
      headers: { 'api-subscription-key': key(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        model: process.env.CALL_TTS_MODEL ?? 'bulbul:v3',
        speaker: process.env.CALL_VOICE ?? 'advait',
        language_code: process.env.CALL_LANGUAGE ?? 'hi-IN',
        speech_sample_rate: TTS_RATE,
        output_audio_codec: 'linear16',
        enable_preprocessing: true,
        pace: Number(process.env.CALL_PACE ?? 1.08),
        temperature: Number(process.env.CALL_TTS_TEMPERATURE ?? 0.65),
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    });
    if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('audio/pcm')) {
      throw new Error(`Sarvam PCM stream unavailable (${response.status})`);
    }
    const reader = response.body.getReader();
    let pending = Buffer.alloc(0);
    let left = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        signal.throwIfAborted();
        if (value) pending = Buffer.concat([pending, value]);
        const available = Math.floor(pending.length / 2) - left;
        const count = done ? available : Math.floor((available - 16) / 480) * 480;
        if (count > 0) {
          const samples = new Int16Array(left + count + (done ? 0 : 16));
          for (let i = 0; i < samples.length; i++) samples[i] = pending.readInt16LE(i * 2);
          const audio = upsampleTo48(samples, TTS_RATE).subarray(left * 2, (left + count) * 2);
          pending = pending.subarray((left + count - 16) * 2);
          left = 16;
          started = true;
          yield toFrames(audio);
        }
        if (done) break;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    if (!started) throw new Error('Empty Sarvam PCM stream');
  } catch (error) {
    // A fallback after emitting even one packet would repeat part of the answer.
    if (started || signal.aborted) throw error;
    console.warn('[voice] using WAV fallback', error instanceof Error ? error.message : error);
    const pcm = await speak(text, signal);
    signal.throwIfAborted();
    yield toFrames(levelSpeech(pcm));
  }
}
