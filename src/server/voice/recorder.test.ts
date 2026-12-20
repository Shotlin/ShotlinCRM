import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/client', () => ({ db: {} }));
vi.mock('../services/messages/send', () => ({ sendManualMessage: vi.fn() }));
vi.mock('../storage', () => ({ putPrivateMedia: vi.fn(), mediaKindFor: vi.fn() }));
vi.mock('../agent/alert', () => ({ adminPhones: () => [] }));
const { CallRecorder } = await import('./recorder');

// A clean 300 Hz tone cut into 20 ms pieces, arriving with network jitter.
const tone = (from: number, n: number) => Int16Array.from({ length: n }, (_, i) => Math.round(8000 * Math.sin((2 * Math.PI * 300 * (from + i)) / 16_000)));
const clicks = (wav: Buffer) => {
  let count = 0;
  for (let i = 46; i + 2 < wav.length; i += 2) if (Math.abs(wav.readInt16LE(i + 2) - wav.readInt16LE(i)) > 6000) count += 1;
  return count;
};

afterEach(() => vi.useRealTimers());

describe('call recorder', () => {
  it('keeps jittery audio continuous: no overlaps, no holes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const recorder = new CallRecorder();
    recorder.begin();
    let t = 0;
    for (let piece = 0; piece < 250; piece += 1) {
      // Pieces come every 20 ms on average, sometimes 15 ms early, sometimes 15 ms late.
      vi.setSystemTime(1_000_000 + Math.max(0, piece * 20 + ((piece * 7) % 31) - 15));
      recorder.heard(tone(t, 320));
      t += 320;
    }
    const wav = recorder.wav() as Buffer;
    expect(clicks(wav)).toBe(0);
    // About 5 seconds, not stretched or squashed by the jitter.
    expect((wav.length - 44) / 2 / 16_000).toBeGreaterThan(4.9);
    expect((wav.length - 44) / 2 / 16_000).toBeLessThan(5.1);
  });
  it('keeps a real pause between two answers', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const recorder = new CallRecorder();
    recorder.begin();
    recorder.spoke(tone(0, 16_000));
    vi.setSystemTime(1_003_000);
    recorder.spoke(tone(0, 16_000));
    expect(((recorder.wav() as Buffer).length - 44) / 2 / 16_000).toBeCloseTo(4, 1);
  });
});
