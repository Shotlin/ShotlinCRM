// Pure rules for payment claims.
const paidWords = /(payment|paisa|paise|amount|rupees?|rs|₹)? ?(kar ?(diya|di|dia)|ho ?gaya|bhej ?(diya|di)|done|sent|paid|transfer(red)?)\b|^paid\b|i have paid|पेमेंट (कर दिया|हो गया)|भेज दिया/i;
const notPaid = /nahi|nhi|not|kab|kaise|kar ?(dunga|denge|doonga)|karunga|karenge|later|kal\b|\?|नहीं|करूंगा/i;

export const saysPaid = (text: string) => paidWords.test(text) && /pay|paisa|paise|amount|₹|rs|rupee|transfer|paid|पेमेंट|पैसा/i.test(text) && !notPaid.test(text);

// "#P12 yes 2950" or "#P12 no" from a founder.
export function founderDecision(text: string): { id: number; approve: boolean; amount: number | null } | null {
  const match = text.trim().match(/^#\s?p(\d+)\s+(yes|ok|approve|approved|haan|ha|no|nahi|reject)(?:\s+(?:(?:rs\.?|₹)\s*)?(\d+|\d{1,3}(?:,\d{2})*,\d{3}))?$/i);
  if (!match || +match[1] < 1 || +match[1] > 2147483647 || (match[3] && +match[3].replaceAll(',', '') > 2147483647)) return null;
  const approve = !/^(no|nahi|reject)$/i.test(match[2]);
  return { id: Number(match[1]), approve, amount: match[3] ? Number(match[3].replace(/,/g, '')) : null };
}

// Paise before 18% GST, such that tax and rounding give back what was paid.
export const beforeGst = (rupees: number) => Math.round((rupees * 100 * 100) / 118);

// Screenshot evidence is an exception report, never a ledger entry.
export function paymentChecks(input: {
  amount: number; utr: string; payee: string; expected: number[]; duplicate: boolean;
  upi?: string; account?: string;
}) {
  const issues: string[] = [];
  if (!input.utr || !/^[A-Z0-9]{8,35}$/i.test(input.utr)) issues.push('reference unreadable');
  if (input.duplicate) issues.push('reference already used');
  if (!input.expected.length) issues.push('no open amount to match');
  else if (!input.expected.includes(input.amount)) issues.push('amount mismatch');
  const payee = input.payee.trim().toLowerCase();
  if (!payee) issues.push('recipient not visible');
  else if (![input.upi, input.account].some((v) => v && v.trim().toLowerCase() === payee)) issues.push('recipient mismatch or masked');
  return issues.length ? issues.join(', ') : 'amount and recipient match, reference present';
}

import { identityMarker } from '../agreements/identity';
import type { Reading } from '../agreements/document-ocr';
import { GST_STATES } from '../../features/invoices/gst/states';

export function receipt(scan: Reading) {
  const lines = scan.pages.flat();
  const all = lines.map(l => l.text).join(' ');
  if (identityMarker.test(all) || /gstin|registration certificate|permanent account number|tax invoice|passport|pan card|driving licence/i.test(all)) return null;
  const text = lines.filter(l => l.score >= .75).map(l => l.text).join(' ');
  if (!/payment (?:was )?(?:successful|done|completed)|paid (?:to|successfully)|sent to|transaction successful|transfer successful|money sent|debited|भुगतान सफल|सफलतापूर्वक|पेमेंट सफल/i.test(text)
    || !/upi|utr|transaction id|bank ref|[₹]|rs\.?\s*\d|inr|imps|neft/i.test(text)
    || /unsuccessful|failed|pending|processing|reversed|refund|not successful|विफल|लंबित/i.test(all)) return null;
  const clear = lines.filter(l => l.score >= .93).map(l => l.text).join(' ');
  const amounts = new Set([...clear.matchAll(/(?:₹|\bRs\.?|\bINR)\s*([\d,]+(?:\.\d+)?)/gi)].map(m => Number(m[1].replaceAll(',',''))));
  const [amount] = amounts;
  const utr = clear.match(/(?:\bUTR|UPI (?:ref(?:erence)?(?: no)?|transaction id)|bank ref(?:erence)?(?: no)?)\s*[:.#-]?\s*([a-z0-9]{8,35})\b/i)?.[1] ?? clear.match(/transaction id\s*[:.#-]?\s*([a-z0-9]{8,35})\b/i)?.[1] ?? '';
  const payee = clear.match(/(?:paid to|sent to|payee|recipient|to:)\s+([^\s@]+@[\w.-]+)/i)?.[1] ?? '';
  const date = clear.match(/\b\d{1,2}[-/ ](?:\d\d?|[a-z]{3,9})[, /-]+20\d\d\b/i)?.[0] ?? '';
  return { amount: amounts.size === 1 && Number.isInteger(amount) && amount > 0 && amount <= 2147483647 ? amount : 0,
    utr: /\d/.test(utr) ? utr.toUpperCase() : '', payee, date };
}

export function agreementBilling(fields: { business: string; address: string; gstin: string; party?: string }) {
  const { business, address, gstin, party } = fields;
  if (!business || !address || (party === 'individual' && gstin)) return null;
  const pin = address.match(/\b[1-9]\d{5}\b/)?.[0];
  const states = GST_STATES.filter(s => new RegExp('\\b'+s.name+'\\b','i').test(address));
  if (!pin || states.length !== 1 || (gstin && !gstin.startsWith(states[0].code))) return null;
  return { name: business, address, cityStatePin: states[0].name + ' ' + pin, stateCode: states[0].code, placeOfSupply: states[0].name, gstin: gstin || undefined };
}
