import { expect, it } from 'vitest';
import { restrictedPhone, nonBuyer, suppressed } from './restrictions';
it.each(['+92 300 1234567', '00923001234567', '923001234567:2@s.whatsapp.net'])('blocks %s', (n) =>
  expect(restrictedPhone(n)).toBe(true),
);
it.each(['919230012345', '9230012345'])('does not infer +92 from local number %s', (n) =>
  expect(restrictedPhone(n)).toBe(false),
);
it.each(['I want to join your team', 'My CV.pdf', 'job chahiye', 'नौकरी चाहिए', 'looking for an internship'])(
  'suppresses %s',
  (s) => expect(nonBuyer(s)).toBeTruthy(),
);
it('protects buyers and opt outs', () => {
  expect(nonBuyer('Please build a job portal and resume builder')).toBeNull();
  expect(suppressed({ phone: '911234567890', tags: ['opted-out'] })).toBe(true);
});
