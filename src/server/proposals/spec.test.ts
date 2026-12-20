import { describe, expect, it } from 'vitest';
import { checkReply } from '../agent/guard';
import { customFrom, modulesFrom, proposalMessage, specFromDeal, specReference } from './spec';

describe('proposal spec', () => {
  it('reads modules from loose words', () => {
    expect(modulesFrom('Grocery + Pharmacy')).toEqual(['grocery', 'medical']);
    expect(modulesFrom('restaurant, bike taxi, salon')).toEqual(['food', 'services', 'rides']);
    expect(modulesFrom('nothing known')).toEqual([]);
  });
  it('keeps what a proposal had, for the next change', () => {
    const spec = { client: 'Harsh', business: 'grocery in Bhairunda', vendor: 'multi' as const, modules: ['medical', 'grocery'] as ('grocery' | 'medical')[], custom: ['Pay later khata'] };
    expect(specReference(spec)).toBe('Grocery + Medical · Multi vendor');
    expect(specFromDeal(specReference(spec), 'grocery, medical · multi vendor\nBusiness: grocery in Bhairunda\nCustom: Pay later khata')).toEqual({ vendor: 'multi', modules: ['grocery', 'medical'], business: 'grocery in Bhairunda', custom: ['Pay later khata'] });
    expect(customFrom('a | Loyalty points |  ')).toEqual(['Loyalty points']);
  });
  it('writes a message that passes the price check in every language', () => {
    const spec = { client: 'Harsh', business: '', vendor: 'single' as const, modules: ['grocery', 'food', 'medical'] as ('grocery' | 'food' | 'medical')[], custom: [] };
    for (const language of ['hinglish', 'english', 'bengali'] as const) {
      const text = proposalMessage(spec, 'https://crm.shotlin.in/s/abc', language);
      expect(text).toContain('₹70,000');
      expect(text).toContain('₹9,000');
      expect(checkReply(text)).toBeNull();
    }
  });
});
