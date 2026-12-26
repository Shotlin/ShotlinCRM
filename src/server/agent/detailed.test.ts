import { expect, it } from 'vitest';
import { detailRequest, validateAnswer } from './detailed';
import { toTurn } from './turns';
import { deliveries } from './deliveries';
const items = [
  'development timeline',
  'Android publishing',
  'source and database ownership',
  'hosting after six months',
  'bug fixing',
  'payment gateway and OTP fees',
  'module demo',
  'data export on cancellation',
];
const questions = items.map((s, i) => i + 1 + '. Please clarify ' + s + '?').join('\n');
const req = detailRequest(questions);
const answer = items.map((s, i) => i + 1 + '. ' + s + ' — ' + 'Details of this term. '.repeat(8)).join('\n');
const check = (reply: string, followUp?: string) =>
  validateAnswer({ reply, followUp, group: 'interested', handover: false, reason: 'terms' }, new Set(), req);
it('preserves the eighth question past the old input cutoff', () => {
  expect(
    detailRequest(
      toTurn({ direction: 'inbound', kind: 'text', body: 'Intro '.repeat(120) + '\n' + questions }).text,
    ).count,
  ).toBe(8);
});
it('delivers all eight answers in one message beyond 1200 characters', () => {
  expect(answer.length).toBeGreaterThan(1200);
  expect(check(answer)).toBeNull();
  expect(deliveries(answer)).toHaveLength(1);
  expect(check(answer.split('\n').slice(0, 7).join('\n'))).toBe('missing numbered answers');
});
it('checks the whole answer including the end and retry follow-up', () => {
  expect(check(answer + ' ₹77,777')).toMatch(/price/);
  expect(check(answer, 'UPI ID: wrong')).toBe('payment details');
  expect(check(answer + 'a'.repeat(3900))).toBe('reply is too long');
  expect(
    validateAnswer(
      { reply: answer, group: 'new', reason: 'test', handover: false },
      new Set(),
      detailRequest('Hi'),
    ),
  ).toBe('reply is too long');
});
it('uses the latest English question list even in a previously Hinglish chat',()=>{
 const req=detailRequest('1. What is included?\n2. Will I receive the code?');
 expect(req.english).toBe(true);
 expect(validateAnswer({reply:'1. Haan ji included hai.\n2. Aapko code milta hai.',group:'interested',reason:'test',handover:false},new Set(),req)).toBe('answer in English');
 expect(detailRequest('1. Kya milega?\n2. Code hai?').english).toBe(false);
});
