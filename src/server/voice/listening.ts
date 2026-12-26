// Local evidence uses the provider's submitted audio clock. Wall time still measures latency.
// RMS is measured on signed 16-bit samples, after removing DC. No automatic gain on room noise.
export class Foreground {
  private floor = 35;
  private reference = 0;
  private levels: number[] = [];
  private lastStrong = -Infinity;
  private samples = 0;
  private evidence: { at: number; ms: number; wall: number }[] = [];
  private consumed = 0;
  private readonly minimum = Number(process.env.CALL_MIN_RMS ?? 115);

  audio(pcm: Int16Array, speechActive = false) {
    if (!pcm.length) return pcm;
    let sum = 0;
    let power = 0;
    for (const sample of pcm) { sum += sample; power += sample * sample; }
    const rms = Math.sqrt(Math.max(0, power / pcm.length - (sum / pcm.length) ** 2));
    const ms = pcm.length / 16;
    this.samples += pcm.length;
    const at = this.samples / 16;
    if (!speechActive) this.levels.push(rms);
    if (this.levels.length >= 50) {
      // A second of continuous speech mustn't raise the floor to the caller's volume.
      const low = this.levels.sort((a, b) => a - b)[5];
      this.floor = Math.min(240, this.floor * 0.7 + low * 0.3);
      this.levels = [];
    }
    this.reference *= Math.exp(-ms / 8000);
    const threshold = Math.max(this.minimum, this.floor * 2.4, Math.min(650, this.reference * 0.16));
    if (rms >= threshold) {
      this.lastStrong = at;
      this.evidence.push({ at, ms, wall: Date.now() });
      this.reference += Math.max(0, Math.min(4500, rms) - this.reference) * 0.09;
    }
    // Bound storage even for an uninterrupted monologue.
    if (this.evidence.length > 6000) this.evidence.splice(0, 3000);
    // Keep softer consonants at the edges and within words.
    return at - this.lastStrong <= 180 || rms >= threshold * 0.55 ? pcm : new Int16Array(pcm.length);
  }

  // Only a freshly gated silent frame can be omitted. No evidence in it.
  skipSilence(samples: number) { this.samples -= samples; }

  get position() { return this.samples / 16; }

  inspect(start: number, end = this.position, consume = false) {
    let ms = 0;
    let last = 0;
    for (const frame of this.evidence) {
      if (frame.at <= Math.max(this.consumed, start) || frame.at > end) continue;
      ms += frame.ms;
      last = frame.wall;
    }
    if (consume) {
      this.consumed = Math.max(this.consumed, end);
      this.evidence = this.evidence.filter((frame) => frame.at > end);
    }
    return { ms, last };
  }
}

const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const filler = /^(?:uh+|um+|h+m+|huh|ah+|oh+|अ+|आ+|उ+|हम्म+|हूँ|हूं|अच्छा|ओह|हां|हाँ|जी|yes|yeah|haan?|ji|ok(?:ay)?|ओके|ठीक|done|डन)$/u;
export const acknowledgement = (text: string) => normalize(text).replace(/ठीक है/g, 'ठीक').split(' ').every((word) => filler.test(word));

export function discardReason(text: string, overlapping: boolean, recentSpeech: string) {
  const words = normalize(text);
  if (!words || /^(?:noise|background noise|inaudible|unintelligible|music|silence|no speech|शोर|संगीत)$/.test(words)) return 'noise';
  if (acknowledgement(text) && (overlapping || words.split(' ').length >= 3 ||
    /^(?:uh+|um+|h+m+|huh|ah+|oh+|अ+|आ+|उ+|हम्म+|हूँ|हूं|अच्छा|ओह|done|डन)(?: |$)/.test(words))) return 'filler';
  // Speakerphone echo can be loud enough to pass VAD. Match whole words only.
  if (recentSpeech && words.split(' ').length >= 3 && (' ' + normalize(recentSpeech) + ' ').includes(' ' + words + ' ')) return 'echo';
  return null;
}

// Allow a longer breath after an unfinished clause. Complete questions need no extra timer.
export function unfinished(text: string) {
  return !/[?？]$/.test(text) && /(?:^|\s)(?:and|but|because|also|i want to|i need a|और|पर|लेकिन|क्योंकि|फिर|मतलब|मुझे|मैं चाहता हूँ कि|aur|lekin|mujhe)[.,।…]*$/i.test(text);
}

export function prematureProposal(sentence: string) {
  if (!/proposal|प्रपोज़?ल|प्रस्ताव/i.test(sentence)) return false;
  return /भेज\s*(?:रहा|रही|दिया|दूँगा|देता|दी है)|sent\b|(?:i['’]?m|i am|we are) sending|(?:i['’]ll|i will|we will) send|send (?:कर रहा|कर दिया|करता|kar raha|kar diya)|bhej (?:raha|diya|deta)/i.test(sentence);
}

// Detect a delayed speakerphone copy of our own audio, before ASR can rewrite
// it in another script. Compare 20 ms at 4 kHz across the last 800 ms of playout.
// A different voice mixed over the echo should still reach the recognizer.
export class EchoFilter {
  private reference = new Float32Array(3200);
  private input = new Float32Array(80);
  private playedAt = -Infinity;

  played(frame: Int16Array) {
    if (frame.length !== 320) return;
    const now = Date.now();
    if (now - this.playedAt > 800) this.reference.fill(0);
    this.playedAt = now;
    this.reference.copyWithin(0, 80);
    this.reduce(frame, this.reference, this.reference.length - 80);
  }

  private reduce(frame: Int16Array, target: Float32Array, offset: number) {
    for (let i = 0; i < 80; i++) {
      const j = i * 4;
      target[offset + i] = (frame[j] + frame[j + 1] + frame[j + 2] + frame[j + 3]) / 4;
    }
  }

  matches(frame: Int16Array) {
    if (frame.length !== 320 || Date.now() - this.playedAt > 800) return false;
    const ref = this.reference;
    this.reduce(frame, this.input, 0);
    let power = 0;
    let refPower = 0;
    for (let i = 0; i < 80; i++) {
      power += this.input[i] ** 2;
      refPower += ref[i] ** 2;
    }
    if (power < 80 * 40 ** 2) return false;
    for (let at = 0; at <= ref.length - 80; at++) {
      if (at) refPower += ref[at + 79] ** 2 - ref[at - 1] ** 2;
      if (refPower < 80 * 80 ** 2) continue;
      let dot = 0;
      for (let i = 0; i < 80; i++) dot += ref[at + i] * this.input[i];
      if (dot ** 2 > 0.82 ** 2 * power * refPower) return true;
    }
    return false;
  }
}
