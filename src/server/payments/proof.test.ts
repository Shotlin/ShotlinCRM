import { describe, expect, it } from 'vitest';
import { beforeGst, founderDecision, saysPaid } from './proof';

describe('payment claims', () => {
  it('hears "I have paid" but not promises or questions', () => {
    for (const text of ['payment kar diya', 'paid', 'payment done sir', 'paise bhej diya', 'amount transfer ho gaya', 'पेमेंट कर दिया']) expect(saysPaid(text), text).toBe(true);
    for (const text of ['kal payment karunga', 'payment kab karna hai?', 'abhi payment nahi kiya', 'done', 'demo bhej diya?', 'payment kaise karu']) expect(saysPaid(text), text).toBe(false);
  });
  it('reads only an explicit founder decision', () => {
    expect(founderDecision('#P12 yes 2,950')).toEqual({ id: 12, approve: true, amount: 2950 });
    expect(founderDecision('#p3 ok')).toEqual({ id: 3, approve: true, amount: null });
    expect(founderDecision('#P3 no')).toEqual({ id: 3, approve: false, amount: null });
    for (const text of ['yes', '#3 45000', 'P3 yes', '#P3 maybe']) expect(founderDecision(text), text).toBeNull();
  });
  it('splits GST so the total matches', () => {
    expect(beforeGst(2950)).toBe(250_000);
    expect(beforeGst(7080)).toBe(600_000);
  });
});
