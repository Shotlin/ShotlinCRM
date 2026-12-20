// A proposal goes out from a call only after the founder has heard it read back and clearly said yes.
const yes = /(^|\s)(yes|yeah|yep|ok(ay)?|sure|send( it| kar do)?|confirm(ed)?|haan?|ha|ji|thik|theek|kar do|bhej ?do|bhejo|sahi hai)(\s|$|[.,!])|हाँ|हां|भेज दो|भेजो|कर दो|सही|ठीक/i;
const no = /(^|\s)(no|not|nahi|nhi|mat|ruko|wait|stop|cancel|change|galat|wrong)(\s|$|[.,!])|नहीं|नही|मत|रुक|गलत|बदल/i;

// A question ("ठीक है, पर price क्या?") is not a yes.
export const confirmed = (said: string) => yes.test(said) && !no.test(said) && !said.includes('?');

export type Candidate = { name: string; phone: string };

// Finds the customer the founder meant, by name or by the last digits of the number. Never guesses.
export function matchCustomer<T extends Candidate>(rows: T[], wanted: string): T[] {
  const text = wanted.trim().toLowerCase();
  // "last 4 digits 3343": the count is not part of the number.
  const digits = text.match(/\d{4,}/g)?.at(-1) ?? text.replace(/last \d digits?/g, '').replace(/\D/g, '');
  // Filler words the model adds around the digits are not part of the name.
  const name = text.replace(/\b(last|digits?|number|ending|with|no)\b|[\d+,()-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (digits.length >= 4) {
    const byNumber = rows.filter((row) => row.phone.replace(/\D/g, '').endsWith(digits));
    const byBoth = name.length < 3 ? byNumber : byNumber.filter((row) => row.name.toLowerCase().includes(name));
    return byBoth;
  }
  if (name.length < 3) return [];
  return rows.filter((row) => row.name.toLowerCase().includes(name));
}
