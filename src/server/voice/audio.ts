import OpusScript from 'opusscript';

// WhatsApp calls carry Opus at 48 kHz in 20 ms packets. Sarvam listens at 16 kHz and speaks at a rate we pick.
export const CALL_RATE = 48_000;
export const FRAME_SAMPLES = 960; // 20 ms at 48 kHz
export const LISTEN_RATE = 16_000;

export function createOpus() {
  const codec = new OpusScript(CALL_RATE, 1, OpusScript.Application.VOIP);
  return {
    decode: (packet: Buffer) => {
      const out = codec.decode(packet);
      return new Int16Array(out.buffer, out.byteOffset, out.length / 2).slice();
    },
    encode: (frame: Int16Array) => codec.encode(Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength), FRAME_SAMPLES),
    close: () => codec.delete(),
  };
}

// 48 kHz to 16 kHz: average each group of three samples, which also removes most aliasing for speech.
export function downsample48to16(input: Int16Array): Int16Array {
  const out = new Int16Array(Math.floor(input.length / 3));
  for (let i = 0; i < out.length; i += 1) out[i] = Math.round((input[i * 3] + input[i * 3 + 1] + input[i * 3 + 2]) / 3);
  return out;
}

// Any rate up to 48 kHz, by straight-line interpolation. Good enough for a voice on a phone call.
export function upsampleTo48(input: Int16Array, rate: number): Int16Array {
  if (rate === CALL_RATE) return input;
  const ratio = CALL_RATE / rate;
  const out = new Int16Array(Math.floor(input.length * ratio));
  for (let i = 0; i < out.length; i += 1) {
    const at = i / ratio;
    const left = Math.floor(at);
    const right = Math.min(left + 1, input.length - 1);
    const t = at - left;
    out[i] = Math.round(input[left] * (1 - t) + input[right] * t);
  }
  return out;
}

// Splits audio into 20 ms frames, padding the last one with silence.
export function toFrames(pcm48: Int16Array): Int16Array[] {
  const frames: Int16Array[] = [];
  for (let start = 0; start < pcm48.length; start += FRAME_SAMPLES) {
    const frame = new Int16Array(FRAME_SAMPLES);
    frame.set(pcm48.subarray(start, start + FRAME_SAMPLES));
    frames.push(frame);
  }
  return frames;
}

// Reads the samples out of a mono 16-bit WAV file, as Sarvam's text to speech returns.
export function readWav(buffer: Buffer): { pcm: Int16Array; rate: number } {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Not a WAV file');
  let offset = 12;
  let rate = 0;
  let channels = 1;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = buffer.readUInt16LE(offset + 10);
      rate = buffer.readUInt32LE(offset + 12);
    } else if (id === 'data') {
      const end = Math.min(offset + 8 + size, buffer.length);
      const samples = new Int16Array(Math.floor((end - offset - 8) / 2));
      for (let i = 0; i < samples.length; i += 1) samples[i] = buffer.readInt16LE(offset + 8 + i * 2);
      if (channels === 1) return { pcm: samples, rate };
      const mono = new Int16Array(Math.floor(samples.length / channels));
      for (let i = 0; i < mono.length; i += 1) mono[i] = samples[i * channels];
      return { pcm: mono, rate };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('WAV file has no audio');
}

// Splits streamed model text into speakable sentences as soon as each one is complete.
export function takeSentences(buffer: string): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  const pattern = /[^.!?।\n]*[.!?।\n]+(?=\s|$)/g;
  let last = 0;
  for (const match of buffer.matchAll(pattern)) {
    const text = match[0].trim();
    if (text) sentences.push(text);
    last = (match.index ?? 0) + match[0].length;
  }
  return { sentences, rest: buffer.slice(last) };
}
