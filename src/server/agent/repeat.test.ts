// @vitest-environment node
import { expect, it } from 'vitest';
import { alreadySent, claimsDocument, passedOn, saysYes, sendsProposal } from './repeat';
import { checkReply } from './guard';
import { unsafeQuestion } from './qualification';

it('takes a yes in any language, also after Hindi and Bengali letters', () => {
  for (const text of ['H', 'Ha', 'Yes', 'Ok Yes', 'हाँ', 'हां जी', 'হ্যাঁ', 'ji haan']) expect(saysYes(text), text).toBe(true);
  for (const text of ['hello', 'Isme kya karna hai', 'Mujhe bhi paise dena hoga kya', 'Nahi']) expect(saysYes(text), text).toBe(false);
});
it('knows what was already sent, but not what failed', () => {
  const rows = [{ direction: 'outbound', state: 'read', body: 'A? ' }, { direction: 'outbound', state: 'failed', body: 'B?' }, { direction: 'inbound', state: 'read', body: 'C?' }];
  expect([alreadySent(rows, 'A?'), alreadySent(rows, 'B?'), alreadySent(rows, 'C?')]).toEqual([true, false, false]);
});
it('spots a document that is only claimed', () => {
  expect(claimsDocument('Ji sir, proposal bhej raha hoon 👇', 'proposal')).toBe(true);
  expect(claimsDocument('Monthly plan me source code nahi milta.', 'proposal')).toBe(false);
  expect(claimsDocument('Ji sir, app free nahi hai, ₹5,000 per month.', 'agreement')).toBe(false);
});
it('does not send the same proposal four times in ten minutes', () => {
  const before = { vendor: 'multi', modules: ['rides'], custom: [] };
  const now = { asked: true, named: false, recent: true };
  expect(sendsProposal(null, before, now)).toBe(true);
  expect(sendsProposal(before, before, now)).toBe(false);
  expect(sendsProposal(before, { ...before, custom: ['Car types'] }, now)).toBe(false);
  expect(sendsProposal(before, { ...before, custom: ['Car types'] }, { ...now, recent: false })).toBe(true);
  expect(sendsProposal(before, { ...before, modules: ['grocery', 'rides'] }, now)).toBe(true);
  expect(sendsProposal(before, before, { ...now, named: true })).toBe(true);
});
it('passes its own safety checks and promises no call', () => {
  for (const line of Object.values(passedOn)) {
    expect(checkReply(line)).toBeNull();
    expect(unsafeQuestion(line, { requirement: 'app', timeline: 'now', budget: '1' })).toBe(false);
  }
});
