// Words that mean "stop writing to me": no money, no time yet, not interested. Chasing such a person
// annoys them. This is separate from a plain "later", which only stops call offers.
const stop = new RegExp(
  [
    'need (some |more )?time', 'give me (some )?time', 'thoda (time|samay)', '(time|samay) (do|dijiye|chahiye|lagega)', 'ok+ wait',
    '(few|some) months', '(\\d+|kuch|ek do) ?(mahine|month)s? (baad|bad)',
    'zero balance', '(paisa|paise|budget) (nahi|nhi|nahin)', 'no (money|budget)', "(don'?t|do not) have (money|budget)",
    '\\bstudent\\b', 'not (a )?business (owner|man)', 'not interested', "don'?t (message|msg|text)", '\\bskip\\b',
    '(nahi|nhi) (karna|krna|banana|banwana)', '^\\W*((ji|sir|abhi) )?(nahi|nhi) (chahiye|chaiye)', 'बाद में', 'पैसे नहीं', 'पैसा नहीं', 'नहीं चाहिए', 'পরে', 'টাকা নেই', 'লাগবে না',
  ].join('|'),
  'i',
);

export const stopChasing = (text: string) => stop.test(text);

// The customer's last run of messages, whether or not we have answered it.
export function lastSaid(turns: { from: string; text: string }[]) {
  let end = turns.length - 1;
  while (end >= 0 && turns[end].from !== 'customer') end -= 1;
  const said: string[] = [];
  while (end >= 0 && turns[end].from === 'customer') said.push(turns[end--].text);
  return said.reverse().join(' ');
}
