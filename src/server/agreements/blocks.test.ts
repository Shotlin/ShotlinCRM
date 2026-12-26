import { describe, expect, it } from 'vitest';
import { agreementBlocks, agreementMessage, milestonesFor, missingFor, type AgreementSpec } from './blocks';

const spec: AgreementSpec = { business: 'Kadi Fresh Mart', signatory: 'Rimpal Patel', address: 'Station Road, Kadi, Mehsana, Gujarat 382715', gstin: '', vendor: 'multi', modules: ['grocery', 'medical'], custom: [], plan: 'onetime' };

describe('agreement', () => {
  it('splits one time 20/50/30 and monthly 50/50, always adding up', () => {
    const one = milestonesFor(spec);
    expect(one.base).toBe(70_000);
    expect(one.steps.map((s) => s.amountRupees)).toEqual([14_000, 35_000, 21_000]);
    const month = milestonesFor({ ...spec, plan: 'monthly' });
    expect(month.base).toBe(6_500);
    expect(month.steps.map((s) => s.amountRupees)).toEqual([3_250, 3_250]);
    const odd = milestonesFor({ ...spec, vendor: 'single', modules: ['grocery', 'food', 'shop'], plan: 'onetime' });
    expect(odd.steps.reduce((sum, s) => sum + s.amountRupees, 0)).toBe(odd.base);
  });
  it('knows what is missing', () => {
    expect(missingFor(spec)).toEqual([]);
    expect(missingFor({ ...spec, plan: undefined, address: 'Kadi' })).toEqual(['monthly or one-time plan', 'full address with city, state and PIN']);
  });
  it('writes the plan and the client into the text', () => {
    const text = agreementBlocks(spec).map((b) => b.text).join('\n');
    expect(text).toContain('Kadi Fresh Mart');
    expect(text).toContain('Rs. 82,600');
    expect(text).toContain('source code');
    expect(agreementBlocks({ ...spec, plan: 'monthly' }).map((b) => b.text).join('\n')).toContain('No source code');
    expect(agreementMessage(spec, 'https://crm.shotlin.in/s/x', 'hinglish')).toContain('₹16,520');
  });
});

it('rejects incomplete addresses, malformed GSTIN and the supplier GSTIN on customer records', () => {
  expect(missingFor({ ...spec, address: 'Market Road, Kadi, Gujarat' })).toHaveLength(1);
  expect(missingFor({ ...spec, gstin: '123456' })).toContain('valid client GSTIN');
  expect(missingFor({ ...spec, gstin: '19HATPM4170H1Z1' })).toContain('valid client GSTIN');
});
