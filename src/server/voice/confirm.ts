// General acknowledgement vocabulary. Use documentConsent for sends.
const yes = /(^|\s)(yes|yeah|yep|ok(ay)?|sure|send( it| kar do)?|confirm(ed)?|haan?|ha|ji|thik|theek|kar do|bhej ?do|bhejo|sahi hai)(\s|$|[.,!])|हाँ|हां|जी|भेज दो|भेज दीजिए|भेजो|कर दो|कर दीजिए|सही|ठीक|ओके|बिल्कुल|चलो|डन/i;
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

// A conversational "जी" may answer a question. It cannot authorize a document.
// Accept a short, unambiguous instruction only after the relevant spoken readback.
export function documentConsent(kind: 'proposal' | 'agreement', readback: string, reply: string) {
  const document = kind === 'proposal' ? /proposal|प्र[ो]?पोज़?ल|प्रस्ताव/i : /agreement|एग्रीमेंट|अनुबंध/i;
  if (!document.test(readback) || !/(?:भेज|bhej|send).{0,65}[?？]/i.test(readback)) return false;
  if (/[?？]/.test(reply)) return false;
  const words = reply.toLowerCase().replace(/[।!.,，]+/g, ' ').replace(/\s+/g, ' ').trim();
  const request = words.replace(/^(?:(?:जी|हाँ|हां|yes|haan?|ji|ok(?:ay)?|ओके|आप|please|ठीक है|बिल्कुल) )+/u, '');
  if (kind === 'proposal' && /agreement|एग्रीमेंट/i.test(request)) return false;
  if (kind === 'agreement' && /proposal|प्र[ो]?पोज़?ल/i.test(request)) return false;
  return /^(?:(?:proposal|agreement|प्र[ो]?पोज़?ल|एग्रीमेंट) )?(?:(?:send|सेंड)(?: it| (?:the )?(?:proposal|agreement))?(?: please| कर दो| कर दीजिए| kar do)?|भेज ?(?:दो|दीजिए|दीजिये|दें|दो ना)|भेजो|bhej ?(?:do|dijiye|dena)|bhejo)$/iu.test(request);
}
