// A customer may explicitly request a later text. A vague deferral, a call request or
// a suggested time in our own message is never permission to message again.
export function requestedTime(text: string, sentAt: Date) {
  const match = text
    .trim()
    .match(
      /^(?:please |pls )?(?:message me|text me|remind me|whatsapp me|ping me|follow up with me) (today|tomorrow) (?:at )?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)(?: ist)?[.! ]*$/i,
    );
  if (!match || +match[2] < 1 || +match[2] > 12) return null;
  const hour = (Number(match[2]) % 12) + (match[4].toLowerCase() === 'pm' ? 12 : 0);
  if (hour < 9 || hour >= 20) return null;
  const local = new Date(+sentAt + 19800000);
  if (match[1].toLowerCase() === 'tomorrow') local.setUTCDate(local.getUTCDate() + 1);
  local.setUTCHours(hour, Number(match[3] ?? 0), 0, 0);
  const time = new Date(+local - 19800000);
  return +time > +sentAt ? time : null;
}
