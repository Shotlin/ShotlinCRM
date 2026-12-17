import { describe, expect, it } from 'vitest';
import { isWindowOpen, windowEndsAt } from './window';

describe('24-hour window', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  it('is open for 24 hours after the last customer message', () => {
    expect(isWindowOpen(new Date('2026-12-12T00:00:01Z'), now)).toBe(true);
    expect(isWindowOpen(new Date('2026-12-11T11:59:59Z'), now)).toBe(false);
  });
  it('is closed when the customer never wrote', () => {
    expect(isWindowOpen(null, now)).toBe(false);
    expect(windowEndsAt(null)).toBeNull();
  });
});
