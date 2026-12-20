import { describe, expect, it } from 'vitest';
import { checkReply } from './guard';
import { grocery, introPackage, introWelcome } from './intro-text';
import { ownerCommand, phonesIn } from './owner-command';

describe('founder sends a number', () => {
  it('reads Indian and international numbers', () => {
    expect(phonesIn('+919991114761 kindly sent this client data')).toEqual(['+919991114761']);
    expect(phonesIn('98765 43210 ko grocery details bhejo')).toEqual(['+919876543210']);
    expect(phonesIn('send to 09876543210')).toEqual(['+919876543210']);
    expect(phonesIn('+91 98765-43210 restaurant')).toEqual(['+919876543210']);
    expect(phonesIn('#4 45000, 25 days')).toEqual([]);
  });
  it('never takes a phone number for a price', () => {
    expect(ownerCommand('+919991114761 kindly sent this client data and what requirement', [18, 19])).toEqual({ kind: 'ask' });
    expect(ownerCommand('9876543210 ko grocery project details bhejo', [18])).toEqual({ kind: 'ask' });
    expect(ownerCommand('3000 4000 hoga', [18])).toEqual({ kind: 'confirm' });
    expect(ownerCommand('9876543210 ko 45000 bol do', [18])).toEqual({ kind: 'confirm' });
  });
});

describe('introduction texts', () => {
  it('pass the price safety check', () => {
    for (const text of Object.values(grocery)) expect(checkReply(text)).toBeNull();
    for (const product of ['grocery', 'restaurant', 'fullmart'] as const) {
      const pack = introPackage(product, 'hinglish');
      expect(checkReply(pack.first)).toBeNull();
      expect(checkReply(pack.second)).toBeNull();
    }
  });
  it('sends the full package on the first reply after a founder introduction', () => {
    const turns = [{ from: 'shotlin' as const, text: 'Hello Harsh 🙏 Shotlin se.' }, { from: 'customer' as const, text: 'Demo bhejo' }];
    const decision = introWelcome(['founder-intro:grocery'], turns);
    expect(decision?.followUp).toBe(grocery.hinglish);
    expect(introWelcome(['ai:ready'], turns)).toBeNull();
  });
});
