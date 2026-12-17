import { describe, expect, it } from 'vitest';
import { phoneCountry } from './country';

describe('phoneCountry', () => {
  it('finds India, the US and Australia from the prefix', () => {
    expect(phoneCountry('+919876543210')).toMatchObject({ code: 'IN', name: 'India', flag: '🇮🇳' });
    expect(phoneCountry('+16178608077')).toMatchObject({ code: 'US', flag: '🇺🇸' });
    expect(phoneCountry('61412345678')).toMatchObject({ code: 'AU', flag: '🇦🇺' });
  });
  it('returns null for a chat with no number', () => {
    expect(phoneCountry('')).toBeNull();
  });
});
