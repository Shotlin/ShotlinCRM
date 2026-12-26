import { describe, expect, it } from 'vitest';
import { asksToPay } from './asks';
import { payToken, readPayToken, upiLink } from './link';

describe('asksToPay', () => {
  it('hears a request to pay us', () => {
    for (const text of ['payment kaise karna hai', 'how to pay?', 'UPI id bhejo', 'scanner send karo', 'account details do', 'QR code bhejiye', 'paise kahan bhejne hai', 'payment karna hai', 'पेमेंट कैसे करें']) expect(asksToPay(text), text).toBe(true);
  });
  it('ignores questions about payments inside their app', () => {
    for (const text of ['app me payment kaise hoga', 'payment gateway integrate hoga?', 'customer payment kaise karega', 'price kya hai', 'UPI payment option milega app mein?', 'order kaha ayenge dilivery kaise hogi or payment term kya honge ?']) expect(asksToPay(text), text).toBe(false);
  });
});

describe('pay link', () => {
  it('cannot be changed by the customer', () => {
    const token = payToken({ n: 'Ramesh', o: [{ l: 'Advance', a: 7080 }] }, 'secret-for-test-only');
    expect(readPayToken(token, 'secret-for-test-only')?.o[0].a).toBe(7080);
    const [body, sign] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ n: 'Ramesh', o: [{ l: 'Advance', a: 1 }] })).toString('base64url');
    expect(readPayToken(`${forged}.${sign}`, 'secret-for-test-only')).toBeNull();
    expect(readPayToken(`${body}.x`, 'secret-for-test-only')).toBeNull();
  });
  it('builds a UPI link with and without an amount', () => {
    expect(upiLink('shotlin@ybl', 7080)).toBe('upi://pay?pa=shotlin@ybl&pn=Shotlin&am=7080.00&cu=INR&tn=Shotlin%20payment');
    expect(upiLink('shotlin@ybl')).not.toContain('am=');
  });
});
