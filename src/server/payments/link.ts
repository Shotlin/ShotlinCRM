import { createHmac, timingSafeEqual } from 'node:crypto';

// What the payment page shows: a name and the amounts, signed so a customer cannot edit them.
export type PayRequest = { n: string; o: { l: string; a: number }[] };

const secretKey = () => process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '';
const sign = (body: string, secret: string) => createHmac('sha256', `pay:${secret}`).update(body).digest('base64url').slice(0, 32);

export function payToken(request: PayRequest, secret = secretKey()) {
  if (!secret) throw new Error('No server secret to sign payment links');
  const body = Buffer.from(JSON.stringify(request)).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function readPayToken(token: string, secret = secretKey()): PayRequest | null {
  const [body, given] = token.split('.');
  if (!body || !given || !secret) return null;
  const expected = sign(body, secret);
  if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as PayRequest;
  } catch {
    return null;
  }
}

export const upiLink = (upi: string, amount?: number) =>
  `upi://pay?pa=${upi}&pn=Shotlin${amount ? `&am=${amount.toFixed(2)}` : ''}&cu=INR&tn=Shotlin%20payment`;
