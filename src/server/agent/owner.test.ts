import { describe, expect, it } from 'vitest';
import { amountsIn, checkReply } from './guard';
import { ownerCommand } from './owner-command';

describe('founder messages', () => {
  it('sends a price only with its number', () => {
    expect(ownerCommand('#4 45000, 25 days', [4, 5])).toEqual({ kind: 'price', id: 4, answer: '45000, 25 days' });
    expect(ownerCommand('45k hoga', [4])).toEqual({ kind: 'confirm' });
    expect(ownerCommand('kal 3000 ka bill hai', [4, 5])).toEqual({ kind: 'confirm' });
  });
  it('does not take a question or chit chat as a price', () => {
    expect(ownerCommand('aaj kitne meeting hai?', [4])).toEqual({ kind: 'ask' });
    expect(ownerCommand('did 9775845587 reply?', [4])).toEqual({ kind: 'ask' });
    expect(ownerCommand('ok', [4])).toEqual({ kind: 'ignore' });
    expect(ownerCommand('45000', [])).toEqual({ kind: 'ask' });
  });
});

describe('quoted prices', () => {
  it('lets the founder price through, with or without GST, and nothing else', () => {
    const quoted = amountsIn('45,000 and 1.5 lakh for phase two');
    expect(checkReply('Sir, ₹45,000 + GST (₹53,100).', quoted)).toBeNull();
    expect(checkReply('Phase two ₹1.5 lakh.', quoted)).toBeNull();
    expect(checkReply('Sir, ₹42,000 me ho jayega.', quoted)).toContain('price not in the price list');
    expect(checkReply('Sir, ₹45,000.')).toContain('price not in the price list');
  });
});
