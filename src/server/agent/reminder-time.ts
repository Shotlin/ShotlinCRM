// Permission never moves an appointment forward.
export const meetingPending = (at?: Date | null, now = Date.now()) => !!at && at.getTime() > now;

export const REMIND_MINUTES = 10;

// Ring from ten minutes before the meeting. A meeting already well past is left alone.
export function reminderDue(at: Date, now: Date) {
  const minutes = (at.getTime() - now.getTime()) / 60_000;
  return minutes <= REMIND_MINUTES && minutes > -10;
}

// The model gives the time as text; only a believable, upcoming one is kept.
export function meetingDate(value: string | undefined, now = new Date()) {
  const date = new Date(value?.trim() ?? '');
  if (Number.isNaN(date.getTime())) return null;
  const hours = (date.getTime() - now.getTime()) / 3_600_000;
  return hours > -0.25 && hours < 24 * 30 ? date : null;
}
