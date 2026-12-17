import { describe, expect, it } from 'vitest';
import { shouldUpgrade, stateFromWaStatus } from './status';

describe('message tick status', () => {
  it('maps WhatsApp status numbers', () => {
    expect(stateFromWaStatus(0)).toBeUndefined();
    expect(stateFromWaStatus(1)).toBe('sent');
    expect(stateFromWaStatus(2)).toBe('sent');
    expect(stateFromWaStatus(3)).toBe('delivered');
    expect(stateFromWaStatus(4)).toBe('read');
    expect(stateFromWaStatus(5)).toBe('read');
    expect(stateFromWaStatus(null)).toBeUndefined();
  });
  it('only moves forward', () => {
    expect(shouldUpgrade('sent', 'delivered')).toBe(true);
    expect(shouldUpgrade('delivered', 'read')).toBe(true);
    expect(shouldUpgrade('read', 'sent')).toBe(false);
    expect(shouldUpgrade('read', 'delivered')).toBe(false);
    expect(shouldUpgrade('delivered', 'delivered')).toBe(false);
    expect(shouldUpgrade('failed', 'read')).toBe(false);
  });
});
