import { it, expect } from 'vitest';
import {
  callsReady,
  catalog,
  eligible,
  extract,
  knownFacts,
  score,
  unsafeQuestion,
  type Facts,
} from './qualification';
const f: Facts = {
  ...knownFacts('Need single vendor grocery app'),
  intent: 'buy',
  business: 'Market',
  timeline: 'July',
  authority: 'owner',
};
it('quotes catalog prices without a budget and rejects repeated questions', () => {
  expect(catalog(f)).toContain('30,000');
  expect(catalog(f)).toContain('5,000');
  expect(catalog({ ...f, modules: 'grocery, food' })).toContain('50,000');
  expect(catalog({ ...f, modules: undefined })).toBe('');
  expect(callsReady(f)).toBe(true);
  for (const s of [
    'Budget kitna hai?',
    'What is your requirement?',
    'When are you starting?',
    'Founder will call',
  ])
    expect(unsafeQuestion(s, f)).toBe(true);
  expect(unsafeQuestion('What is your budget?', { requirement: 'Custom CRM' })).toBe(false);
});
it('keeps accepted proposal and founder reason distinct from call readiness', () => {
  expect(eligible(f)).toBe(false);
  expect(eligible({ ...f, stage: 'accepted', founderReason: 'Final terms' })).toBe(true);
  expect(eligible({ ...f, stage: 'accepted', intent: 'declined', founderReason: 'test' })).toBe(false);
  expect(score(f, true)).toBe(100);
});
it('ignores unknown values and rejects model claims of verification', () => {
  expect(
    extract({
      sales_business: 'A',
      sales_budget: 'unknown',
      sales_checked_at: 'today',
      sales_approved_by: 'client',
    }),
  ).toEqual({ business: 'A' });
});
