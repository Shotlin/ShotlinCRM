import { describe, expect, it } from 'vitest';
import { cacheableQuestion, normalizeQuestion } from './cache';

describe('answer cache', () => {
  it('treats the same question written differently as one', () => {
    expect(normalizeQuestion('Price kya hai??')).toBe(normalizeQuestion('  price KYA hai 🙏'));
    expect(normalizeQuestion('Hii sir')).toBe('hello');
    expect(normalizeQuestion('দাম কত?')).toBe('দাম কত');
    expect(normalizeQuestion('2 module price')).not.toBe(normalizeQuestion('3 module price'));
  });
  it('only shares answers for a first message', () => {
    expect(cacheableQuestion([{ from: 'customer', text: 'demo' }])).toBe('demo');
    expect(cacheableQuestion([{ from: 'shotlin', text: 'x' }, { from: 'customer', text: 'demo' }])).toBeNull();
  });
});
