import { expect, it } from 'vitest';
import { discardReason, Foreground, prematureProposal, unfinished } from './listening';

const tone = (level: number) => Int16Array.from({ length: 320 }, (_, i) => Math.sin(i * 0.25) * level);
it('rejects silence, DC, faint room sound and distant speech after a louder caller', () => {
  const gate = new Foreground();
  gate.audio(new Int16Array(320).fill(650));
  for (let i = 0; i < 50; i++) gate.audio(tone(40));
  expect(gate.inspect(0).ms).toBe(0);
  for (let i = 0; i < 20; i++) gate.audio(tone(4000));
  expect(gate.inspect(0, gate.position, true).ms).toBe(400);
  for (let i = 0; i < 20; i++) gate.audio(tone(250));
  expect(gate.inspect(0).ms).toBe(0);
  for (let i = 0; i < 15; i++) gate.audio(tone(1400));
  expect(gate.inspect(0).ms).toBe(300);
});

it('ignores filler and echo but keeps a correction and an answer after a question', () => {
  for (const text of ['oh, okay, done', 'हाँ जी', 'हम्म', 'okay yes', '[noise]', '...']) expect(discardReason(text, true, '')).toBeTruthy();
  expect(discardReason('okay yes done', false, '')).toBe('filler');
  expect(discardReason('हाँ जी', false, '')).toBeNull();
  expect(discardReason('नहीं, मेरी दो दुकानें हैं।', true, '')).toBeNull();
  expect(discardReason('app पर काम', true, 'हम app पर काम करते हैं।')).toBe('echo');
  expect(unfinished('मुझे एक app चाहिए और।')).toBe(true);
  expect(unfinished('What is the price?')).toBe(false);
});

it('blocks unverified proposal promises without blocking a request for permission', () => {
  for (const text of ['मैं आपको proposal send कर रहा हूँ।', 'Proposal भेज दिया।', 'I’ll send the proposal.']) expect(prematureProposal(text)).toBe(true);
  expect(prematureProposal('Proposal भेज दूँ?')).toBe(false);
});

it('rejects delayed speakerphone audio across packet boundaries while retaining a different voice', async () => {
  const { EchoFilter } = await import('./listening');
  const echo = new EchoFilter();
  const output = Int16Array.from({ length: 3200 }, (_, i) => Math.sin(i * 0.0001 * i) * 6000);
  for (let i = 0; i < output.length; i += 320) echo.played(output.subarray(i, i + 320));
  const returned = output.slice(704, 1024).map((s) => s / 4);
  expect(echo.matches(returned)).toBe(true);
  expect(echo.matches(returned.map((s, i) => s + 3000 * Math.sin(i * 0.14)))).toBe(false);
});

it('keeps a quiet speaker across a long continuous utterance', () => {
  const gate = new Foreground();
  for (let i = 0; i < 300; i++) gate.audio(tone(210), i > 10);
  expect(gate.inspect(0).ms).toBe(6000);
});
