import { describe, expect, it } from 'vitest';
import { missedStreak } from './missed';

const out = (answered = false) => ({ direction: 'outbound', answeredAt: answered ? new Date() : null });

describe('missedStreak', () => {
  it('counts our unanswered rings since the last connected call', () => {
    expect(missedStreak([out(), out(), out(true), out()])).toBe(2);
  });
  it('is reset by a call the founder made to the business number', () => {
    expect(missedStreak([{ direction: 'inbound', answeredAt: new Date() }, out(), out(), out()])).toBe(0);
  });
  it('ignores calls from the founder that nobody picked up', () => {
    expect(missedStreak([{ direction: 'inbound', answeredAt: null }, out()])).toBe(1);
  });
});
