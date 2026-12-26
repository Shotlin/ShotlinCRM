import { describe, expect, it } from 'vitest';
import { confirmed, matchCustomer } from './confirm';

describe('proposal confirmation on a call', () => {
  it('accepts only a clear yes', () => {
    for (const text of ['हाँ भेज दो', 'haan bhej do', 'yes send it', 'ठीक है', 'ok']) expect(confirmed(text), text).toBe(true);
    for (const text of ['नहीं', 'nahi abhi mat bhejo', 'ruko ek minute', 'galat number hai', 'multi vendor change karo', 'क्या price है']) expect(confirmed(text), text).toBe(false);
  });
  it('finds a customer by name or last digits and never guesses', () => {
    const rows = [{ name: 'Harsh Verma', phone: '+917745983343' }, { name: 'Harsh Jain', phone: '+919896424111' }, { name: 'Santosh', phone: '+919000000001' }];
    expect(matchCustomer(rows, 'harsh')).toHaveLength(2);
    expect(matchCustomer(rows, 'Harsh 3343')).toEqual([rows[0]]);
    expect(matchCustomer(rows, '4111')).toEqual([rows[1]]);
    expect(matchCustomer(rows, 'Harsh, last 4 digits 3343')).toEqual([rows[0]]);
    expect(matchCustomer(rows, 'Ramesh 3343')).toHaveLength(0);
    expect(matchCustomer(rows, 'ha')).toHaveLength(0);
    expect(matchCustomer(rows, 'Ramesh')).toHaveLength(0);
  });
});

describe('Hindi yes', () => {
  it('takes जी and ठीक है as yes', async () => {
    const { confirmed } = await import('./confirm');
    expect(confirmed('जी।')).toBe(true);
    expect(confirmed('जी हाँ, भेज दीजिए')).toBe(true);
    expect(confirmed('नहीं जी')).toBe(false);
  });
});

describe('document consent', () => {
  it('requires a matching readback and an explicit send command', async () => {
    const { documentConsent } = await import('./confirm');
    const readback = 'Single vendor, grocery. Proposal भेज दूँ?';
    for (const reply of ['जी', 'ok', 'yes', 'okay yes done', 'हाँ पर price क्या है', 'मत भेजो', 'send it later', 'send it?', 'send agreement']) {
      expect(documentConsent('proposal', readback, reply), reply).toBe(false);
    }
    for (const reply of ['हाँ, भेज दो।', 'yes send it', 'जी हाँ, भेज दीजिए', 'haan bhej do', 'please send the proposal']) {
      expect(documentConsent('proposal', readback, reply), reply).toBe(true);
    }
    expect(documentConsent('agreement', readback, 'भेज दो')).toBe(false);
    expect(documentConsent('agreement', '', 'भेज दो')).toBe(false);
    expect(documentConsent('agreement', 'Agreement भेज दूँ?', 'भेज दो')).toBe(true);
  });
});

it('accepts the customer’s Hinglish send command after a proposal readback', async () => {
  const { documentConsent } = await import('./confirm');
  const prompt = 'Grocery, single vendor. Proposal भेज दूँ?';
  expect(documentConsent('proposal', prompt, 'ओके आप प्रपोजल सेंड कर दो।')).toBe(true);
  expect(documentConsent('proposal', prompt, 'अभी प्रपोजल सेंड मत करो।')).toBe(false);
});
