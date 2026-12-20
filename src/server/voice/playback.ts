import { streamSpeech } from './sarvam';
import { forSpeech } from './speech-text';

type Play = (frames: Int16Array[], sent: () => void) => void;
type Part = { line: string; queued: number; played: number; complete: boolean };

// At most one phrase in flight ahead of playback. Fetching its first batch early
// hides synthesis latency, but we only drain it once the previous stream ends.
export class Playback {
  private tail = Promise.resolve();
  private nextSlot = Promise.resolve();
  private parts: Part[] = [];
  private failed = false;

  constructor(private signal: AbortSignal, private play: Play) {}

  add(line: string) {
    const part = { line, queued: 0, played: 0, complete: false };
    this.parts.push(part);
    const previous = this.tail;
    const stream = streamSpeech(forSpeech(line), this.signal);
    const first = this.nextSlot.then(() => {
      this.signal.throwIfAborted();
      return stream.next();
    });
    // A later request may fail before the preceding one finishes.
    first.catch(() => undefined);
    this.nextSlot = previous;
    this.tail = previous.then(async () => {
      try {
        let batch = await first;
        while (!batch.done && !this.signal.aborted && !this.failed) {
          part.queued += batch.value.length;
          this.play(batch.value, () => { part.played++; });
          batch = await stream.next();
        }
        part.complete = !!batch.done && part.queued > 0;
      } catch (error) {
        this.failed = true;
        if (!this.signal.aborted) console.warn('[voice] speech failed', error instanceof Error ? error.message : error);
      } finally {
        await stream.return(undefined).catch(() => undefined);
      }
    });
  }

  async finish() { await this.tail; }

  get complete() {
    return this.parts.length > 0 && this.parts.every((p) => p.complete && p.played === p.queued);
  }

  get text() {
    return this.parts.map((p) => p.line).join(' ');
  }

  // Never log an unplayed sentence as a promise to the caller. We have no
  // word alignment within a partially interrupted phrase.
  get spoken() {
    const lines = [];
    for (const part of this.parts) {
      if (!part.played) break;
      if (!part.complete || part.played < part.queued) {
        lines.push('[interrupted]');
        break;
      }
      lines.push(part.line);
    }
    return lines.join(' ');
  }
}
