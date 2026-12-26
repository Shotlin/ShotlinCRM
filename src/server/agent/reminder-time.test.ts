import { describe, expect, it } from 'vitest';
import { meetingDate, reminderDue } from './reminder-time';

const now = new Date('2026-12-12T21:00:00+05:30');

describe('meeting reminders', () => {
  it('rings from ten minutes before, not earlier and not long after', () => {
    expect(reminderDue(new Date('2026-12-12T21:30:00+05:30'), now)).toBe(false);
    expect(reminderDue(new Date('2026-12-12T21:10:00+05:30'), now)).toBe(true);
    expect(reminderDue(new Date('2026-12-12T20:30:00+05:30'), now)).toBe(false);
  });
  it('keeps only a believable time', () => {
    expect(meetingDate('2026-12-13T10:00:00+05:30', now)).not.toBeNull();
    expect(meetingDate('kal subah', now)).toBeNull();
    expect(meetingDate('2026-01-01T10:00:00+05:30', now)).toBeNull();
    expect(meetingDate('', now)).toBeNull();
  });
});

it('keeps the booked time even when Allow arrives one second before the meeting', async () => {
  const { meetingPending } = await import('./reminder-time');
  expect(meetingPending(now, +now - 1000)).toBe(true);
  expect(meetingPending(now, +now)).toBe(false);
  expect(meetingPending(null)).toBe(false);
});
