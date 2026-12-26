import { spokenFrames } from './voice-cache';
import type { VoiceUsage } from './usage';

type Play = (frames: Int16Array[], sent: () => void) => void;
type Part = { line: string; queued: number; played: number; complete: boolean };

// Meter synthesis against actual playout, not the provider's download speed.
// A second of queued audio hides synthesis latency without buying the entire
// answer if the caller interrupts the first sentence.
export class Playback {
  private tail = Promise.resolve();
  private queuedFrames = 0;
  private resume?: () => void;

  private async waitForRoom() {
    if (this.queuedFrames <= 55 || this.signal.aborted) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        this.resume = undefined;
        this.signal.removeEventListener('abort', done);
        resolve();
      };
      this.resume = done;
      this.signal.addEventListener('abort', done, { once: true });
    });
  }
  private parts: Part[] = [];
  private failed = false;

  constructor(private signal: AbortSignal, private play: Play, private usage?: VoiceUsage) {}

  add(line: string) {
    const part = { line, queued: 0, played: 0, complete: false };
    this.parts.push(part);
    this.tail = this.tail.then(async () => {
      await this.waitForRoom();
      if (this.failed || this.signal.aborted) {
        if (this.usage) this.usage.avoidedPhrases++;
        return;
      }
      const stream = spokenFrames(line, this.signal, this.usage);
      try {
        let batch = await stream.next();
        while (!batch.done && !this.signal.aborted && !this.failed) {
          part.queued += batch.value.length;
          this.queuedFrames += batch.value.length;
          this.play(batch.value, () => {
            part.played++;
            if (--this.queuedFrames <= 55) this.resume?.();
          });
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
