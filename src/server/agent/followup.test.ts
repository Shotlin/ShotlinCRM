import { describe, expect, it } from 'vitest';
import { dueFollowUp } from './policy';

const noon = new Date('2026-12-12T12:00:00+05:30');
const ago = (hours: number) => new Date(noon.getTime() - hours * 3_600_000);

describe('follow-ups', () => {
  it('waits three hours, then chases once, then once more near the end of the window', () => {
    expect(dueFollowUp({ now: noon, lastOutboundAt: ago(1), lastInboundAt: ago(2), sent: 0 })).toBe(false);
    expect(dueFollowUp({ now: noon, lastOutboundAt: ago(4), lastInboundAt: ago(5), sent: 0 })).toBe(true);
    expect(dueFollowUp({ now: noon, lastOutboundAt: ago(4), lastInboundAt: ago(10), sent: 1 })).toBe(false);
    expect(dueFollowUp({ now: noon, lastOutboundAt: ago(4), lastInboundAt: ago(21), sent: 1 })).toBe(true);
    expect(dueFollowUp({ now: noon, lastOutboundAt: ago(4), lastInboundAt: ago(21), sent: 2 })).toBe(false);
  });
  it('never writes at night or after the window', () => {
    const night = new Date('2026-12-12T23:00:00+05:30');
    expect(dueFollowUp({ now: night, lastOutboundAt: new Date(night.getTime() - 5 * 3_600_000), lastInboundAt: new Date(night.getTime() - 6 * 3_600_000), sent: 0 })).toBe(false);
    expect(dueFollowUp({ now: noon, lastOutboundAt: ago(10), lastInboundAt: ago(25), sent: 0 })).toBe(false);
  });
});
