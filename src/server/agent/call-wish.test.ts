import { describe, expect, it } from 'vitest';
import { grantedCall, wantsCallNow } from './call-wish';

describe('call requests', () => {
  it('hears a request for a call now', () => {
    for (const text of ['call me', 'Sir call karo', 'abhi call kijiye', 'please phone kar do', 'baat karni hai', 'कॉल करो', 'can you call?', 'call now']) expect(wantsCallNow(text), text).toBe(true);
  });
  it('does not call for later times, refusals or ordinary messages', () => {
    for (const text of ['call mat karo', 'kal 5 baje call karna', 'baad me call karta hu', "don't call", 'price kya hai', 'call center software chahiye', 'video calling app banate ho?']) expect(wantsCallNow(text), text).toBe(false);
  });
  it('recognises the permission tap', () => {
    expect(grantedCall('[Call permission granted: you can call this customer]')).toBe(true);
    expect(grantedCall('[Call permission declined]')).toBe(false);
  });
  it('hears a call wish with spelling slips', () => {
    expect(wantsCallNow('phele mai ek baar call pe baat karna chata hu')).toBe(true);
    expect(wantsCallNow('call par baat karni hai')).toBe(true);
  });
});

it('cancels a pending slot on a declined permission or explicit refusal', async () => {
  const { cancelsCall } = await import('./call-wish');
  for (const text of ['[Call permission declined]', 'call mat karna', 'कॉल मत कीजिए', 'cancel the meeting']) expect(cancelsCall(text)).toBe(true);
  for (const text of ['cancel order', 'kal call karna', 'call me']) expect(cancelsCall(text)).toBe(false);
});
