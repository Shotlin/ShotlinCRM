import OpusScript from 'opusscript';

// WhatsApp calls carry Opus at 48 kHz in 20 ms packets. Sarvam listens at 16 kHz and speaks at a rate we pick.
export const CALL_RATE = 48_000;
export const FRAME_SAMPLES = 960; // 20 ms at 48 kHz
export const LISTEN_RATE = 16_000;

export function createOpus() {
  const codec = new OpusScript(CALL_RATE, 1, OpusScript.Application.VOIP);
  // Clear speech that survives a weak customer network: a higher bitrate, speech mode, and in-band
  // FEC so their phone can rebuild a lost packet from the next one.
  try {
    codec.setBitrate(Number(process.env.CALL_OPUS_BITRATE ?? 40_000));
    codec.encoderCTL(4024, 3001); // OPUS_SET_SIGNAL: voice
    codec.encoderCTL(4012, 1); // OPUS_SET_INBAND_FEC: on
    codec.encoderCTL(4014, 15); // OPUS_SET_PACKET_LOSS_PERC: expect some loss
    codec.encoderCTL(4010, 10); // OPUS_SET_COMPLEXITY: best quality
  } catch (error) {
    console.warn('[voice] opus settings not applied', error instanceof Error ? error.message : error);
  }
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

// A windowed-sinc low-pass kernel for whole-number upsampling: smooth, without the metallic edge
// that straight-line stretching adds.
const kernels = new Map<number, Float32Array>();
function kernel(factor: number) {
  const cached = kernels.get(factor);
  if (cached) return cached;
  const half = 16 * factor;
  const taps = new Float32Array(2 * half + 1);
  for (let i = -half; i <= half; i += 1) {
    const x = i / factor;
    const sinc = i === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const window = 0.42 + 0.5 * Math.cos((Math.PI * i) / half) + 0.08 * Math.cos((2 * Math.PI * i) / half); // Blackman
    taps[i + half] = sinc * window;
  }
  kernels.set(factor, taps);
  return taps;
}

// Up to 48 kHz. 24 and 16 kHz (whole-number steps) use the filter; any other rate falls back to a straight line.
export function upsampleTo48(input: Int16Array, rate: number): Int16Array {
  if (rate === CALL_RATE) return input;
  const factor = CALL_RATE / rate;
  if (Number.isInteger(factor) && factor > 1) {
    const taps = kernel(factor);
    const half = (taps.length - 1) / 2;
    const out = new Int16Array(input.length * factor);
    for (let m = 0; m < out.length; m += 1) {
      let sum = 0;
      // Only every factor-th upsampled point is a real sample.
      const first = (m - half) % factor === 0 ? m - half : m - half + ((factor - ((m - half) % factor)) % factor);
      for (let j = first; j <= m + half; j += factor) {
        const n = j / factor;
        if (n >= 0 && n < input.length) sum += input[n] * taps[m - j + half];
      }
      out[m] = Math.max(-32_768, Math.min(32_767, Math.round(sum)));
    }
    return out;
  }
  const out = new Int16Array(Math.floor(input.length * factor));
  for (let i = 0; i < out.length; i += 1) {
    const at = i / factor;
    const left = Math.floor(at);
    const right = Math.min(left + 1, input.length - 1);
    const t = at - left;
    out[i] = Math.round(input[left] * (1 - t) + input[right] * t);
  }
  return out;
}

// Every sentence at the same steady loudness: quiet ones lifted (at most 3 times), loud ones never clipped.
export function levelSpeech(pcm: Int16Array): Int16Array {
  let peak = 1;
  for (let i = 0; i < pcm.length; i += 1) peak = Math.max(peak, Math.abs(pcm[i]));
  const gain = Math.min(3, (0.85 * 32_767) / peak);
  if (Math.abs(gain - 1) < 0.05) return pcm;
  return Int16Array.from(pcm, (value) => Math.round(value * gain));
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

// Keep punctuation inside numbers, domains and stage directions intact. A long
// clause can start playing at a comma while the rest is still being written.
export function takeSentences(buffer: string): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let start = 0;
  let close = '';
  const pairs: Record<string, string> = { '(': ')', '[': ']', '*': '*' };
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i];
    if (close) {
      if (c === close) close = '';
      continue;
    }
    if (pairs[c]) { close = pairs[c]; continue; }
    const clause = /[,;—]/.test(c) && i - start >= 42 && /\s/.test(buffer[i + 1] ?? '');
    // Some responses contain no punctuation. Prefer a phrase boundary before
    // the next conjunction and keep monetary values and guard-sensitive text intact.
    const boundary = i - start >= 90 && /\s/.test(c) &&
      /(?:^|\s)(and|but|so|then|because|और|फिर|लेकिन|इसलिए|जिससे|ताकि)$/i.test(buffer.slice(start, i)) &&
      !/₹|password|upi|account|proposal|प्रपोज़?ल/i.test(buffer.slice(start, i));
    if (boundary) {
      const at = buffer.lastIndexOf(' ', i - 1);
      if (at > start) { sentences.push(buffer.slice(start, at).trim()); start = at + 1; }
      continue;
    }
    if (!clause && !/[.!?।\n]/.test(c)) continue;
    if (c === '.') {
      if (buffer[i + 1] && !/[\s.!?]/.test(buffer[i + 1])) continue;
      if (i === buffer.length - 1 && /\d/.test(buffer[i - 1])) continue;
      if (/\b(?:mr|mrs|dr|rs)$/i.test(buffer.slice(start, i))) continue;
    }
    while (/[.!?।\n]/.test(buffer[i + 1] ?? '')) i++;
    const part = buffer.slice(start, i + 1).trim();
    if (part) sentences.push(part);
    start = i + 1;
  }
  return { sentences, rest: buffer.slice(start) };
}
