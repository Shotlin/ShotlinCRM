import { describe, expect, it } from 'vitest';
import { allPriceAmounts, inr, quote } from './pricing';

describe('price rule', () => {
  it('prices one module', () => {
    expect(quote('single', ['grocery']).oneTime).toMatchObject({ total: 30_000, gst: 5_400, withGst: 35_400 });
    expect(quote('multi', ['grocery']).oneTime.total).toBe(50_000);
    expect(quote('single', ['grocery']).monthly).toMatchObject({ total: 5_000, withGst: 5_900 });
    expect(quote('multi', ['food']).monthly.total).toBe(5_000);
  });
  it('adds ₹20,000 or ₹1,500 for each extra module', () => {
    const q = quote('multi', ['grocery', 'food', 'shop', 'services', 'medical']);
    expect(q.extraModules).toBe(4);
    expect(q.oneTime.total).toBe(130_000);
    expect(q.monthly.total).toBe(11_000);
    expect(quote('single', ['grocery', 'medical']).oneTime.total).toBe(50_000);
    expect(quote('single', ['grocery', 'medical']).monthly.total).toBe(6_500);
  });
  it('ignores repeats and unknown names', () => {
    expect(quote('multi', ['food', 'food', 'pizza']).modules).toEqual(['food']);
    expect(quote('multi', []).modules).toEqual(['grocery']);
  });
  it('lists every amount it can produce and writes rupees the Indian way', () => {
    expect(allPriceAmounts()).toEqual(expect.arrayContaining([30_000, 50_000, 5_000, 20_000, 1_500, 1_000, 130_000, 11_000, 4_500, 29_500, 25_000, 300_000, 153_400]));
    expect(inr(130000)).toBe('₹1,30,000');
  });
});
