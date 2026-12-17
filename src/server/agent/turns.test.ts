import { describe, expect, it } from 'vitest';
import { callRules, isClosed, taskFor, toTurn, callDone, wantsAnotherCall } from './turns';

describe('chat turns', () => {
  it('names our GST certificate so it is not offered again', () => {
    expect(toTurn({ direction: 'outbound', kind: 'document', body: '[document]', file: 'AA1908240126338_RC04092024.pdf' }).text).toContain('GST registration certificate');
  });
  it('stops after yes to a statement, but not after yes to a question', () => {
    const c = (text: string) => ({ from: 'customer' as const, text });
    const s = (text: string) => ({ from: 'shotlin' as const, text });
    expect(isClosed([s('Done sir, aaj 9:30 baje call karte hain 👍'), c('Sure')])).toBe(true);
    expect(isClosed([s('Abhi call karein?'), c('yes')])).toBe(false);
    expect(isClosed([s('Done sir.'), c('ok but price?')])).toBe(false);
  });
  it('does not keep asking for a call', () => {
    const turns = [{ from: 'shotlin' as const, text: 'Abhi call karein ya aaj raat 9:30 baje?' }, { from: 'customer' as const, text: 'price?' }];
    expect(callRules(turns, false, false)).toMatch(/do not offer/);
    expect(callRules(turns, false, true)).toBe('');
    expect(callRules([turns[1]], true, false)).toMatch(/do not offer/);
    expect(callRules([turns[1]], false, false)).toBe('');
  });
  it('moves forward after a bare ok', () => {
    const before = { from: 'shotlin' as const, text: 'file' };
    for (const text of ['Ok', 'ok sir', 'Thik ache da', '👍', 'Hmm ok']) expect(taskFor([before, { from: 'customer', text }]), text).toBeDefined();
    expect(taskFor([before, { from: 'customer', text: 'ok but price?' }])).toBeUndefined();
    expect(taskFor([{ from: 'customer', text: 'Ok' }])).toBeUndefined();
  });
});

describe('after a founder has called', () => {
  it('tells the agent the call is over, only when they talked', () => {
    const at = new Date('2026-12-12T15:40:00Z');
    expect(callDone('talked', at, 'wants monthly plan')).toContain('Do not say a founder will call');
    expect(callDone('talked', at, 'wants monthly plan')).toContain('wants monthly plan');
    expect(callDone('no_answer', at, '')).toBe('');
    expect(callDone(null, null, '')).toBe('');
  });
});

describe('another call after one is done', () => {
  const now = new Date('2026-12-12T17:00:00Z');
  it('ignores the old "call now" and accepts a new request', () => {
    expect(wantsAnotherCall(true, false, now, now)).toBe(false);
    expect(wantsAnotherCall(true, false, null, now)).toBe(false);
    expect(wantsAnotherCall(true, true, null, now)).toBe(true);
    expect(wantsAnotherCall(true, false, new Date('2026-12-13T11:00:00Z'), now)).toBe(true);
    expect(wantsAnotherCall(false, false, null, now)).toBe(true);
  });
});
