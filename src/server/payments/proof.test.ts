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

it('reports conflicting or missing screenshot evidence independently', async () => {
  const { paymentChecks } = await import('./proof');
  const input = { amount: 2950, expected: [2950], utr: '123456789012', duplicate: false, payee: 'store@example', upi: 'store@example' };
  expect(paymentChecks(input)).toContain('recipient match');
  expect(paymentChecks({ ...input, duplicate: true, amount: 15, payee: 'other@example' })).toBe('reference already used, amount mismatch, recipient mismatch or masked');
  expect(paymentChecks({ ...input, payee: '', utr: '' })).toContain('reference unreadable');
});

import { receipt, agreementBilling } from './proof';
import { personalLines } from '../agreements/identity';
const scan = (...lines:string[]) => ({ms:1,pages:[lines.map(text => ({text,score:.99}))]});
it('extracts evidence from local OCR without rounding or treating pending transactions as paid',()=>{
  const lines = ['Payment successful','Paid to shop@example','₹2,950.00','UPI transaction ID','123456789012','12 Jan 2026'];
  expect(receipt(scan(...lines))).toEqual({amount:2950,utr:'123456789012',date:'12 Jan 2026',payee:'shop@example'});
  for(const marker of ['Pending','Failed','GSTIN','UIDAI','Aadhaar','Reversed']) expect(receipt(scan(...lines,marker))).toBeNull();
  expect(receipt(scan(...lines,'Rs. 77.50'))?.amount).toBe(0);
  expect(receipt(scan('Paid to shop@example','₹12.52'))?.amount).toBe(0);
  expect(personalLines(scan('Aadhaar','XXXX XXXX 7890','DOB 01/02/1999','Test Person','Male','Road 5 Gujarat 382715'))).toEqual(['Test Person','Road 5 Gujarat 382715']);
});
it('rejects partial decisions, clauses and invalid amounts',()=>{
  for(const msg of ['#P1 approve later','#P1 yes 400.5','#P1 yes 9,0','#P1 yes 500 if paid','#P0 yes','#P1 approve 999999999999']) expect(founderDecision(msg)).toBeNull();
});
it('distinguishes personal billing from a GST registered company',()=>{
  const party = {business:'Test Buyer',address:'Main Road, Kadi, Gujarat 382715',gstin:''};
  expect(agreementBilling({...party,party:'individual'})).toMatchObject({stateCode:'24',gstin:undefined});
  expect(agreementBilling({...party,gstin:'27ABCDE1234F1Z0'})).toBeNull();
  expect(agreementBilling({...party,address:'Main Road, Pune, Maharashtra 411001',gstin:'27ABCDE1234F1Z0'})).toMatchObject({stateCode:'27',gstin:'27ABCDE1234F1Z0'});
});
