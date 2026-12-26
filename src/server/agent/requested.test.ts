import { expect, it } from 'vitest';
import { requestedTime } from './requested';
it('only schedules an explicit future chat request in business hours', () => {
  const at = new Date('2026-12-31T11:00:00+05:30');
  expect(requestedTime('Please message me tomorrow at 10:30 am', at)?.toISOString()).toBe(
    '2027-01-01T05:00:00.000Z',
  );
  for (const s of [
    'call me tomorrow at 10am',
    'don’t message me tomorrow at 10am',
    'message me today at 9am',
    'message me tomorrow',
    'text me today at 11pm',
    'maybe later',
  ])
    expect(requestedTime(s, at)).toBeNull();
});
