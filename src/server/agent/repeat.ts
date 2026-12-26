import type { language } from './welcome';

type Tongue = ReturnType<typeof language>;
type Row = { direction: string; state: string; body: string };

// True when exactly this text already went to the customer.
export const alreadySent = (rows: Row[], text: string) =>
  rows.some((row) => row.direction === 'outbound' && row.state !== 'failed' && row.body.trim() === text.trim());

// Said only after a founder really was alerted, so it promises nothing more than that.
export const passedOn: Record<Tongue, string> = {
  hinglish: 'Ji, aapki baat maine Sayan aur team tak pahuncha di hai 🙏 Tab tak jo bhi poochna ho, yahin likh dijiye.',
  english: 'I have passed your message on to Sayan and the team 🙏 Meanwhile, you can ask me anything here.',
  bengali: 'আপনার কথা সায়ন আর টিমকে জানিয়ে দিয়েছি 🙏 এর মধ্যে কিছু জানার থাকলে এখানেই লিখুন।',
};

export const proposalAbove: Record<Tongue, string> = {
  hinglish: 'Aapka proposal upar wale link mein hai. Usme kya badalna hai, yahin bata dijiye.',
  english: 'Your proposal is in the link above. Tell me here what you would like changed in it.',
  bengali: 'আপনার proposal উপরের link-এ আছে। কী বদলাতে চান, এখানেই বলুন।',
};

// The model says a document is on its way although none is going out with this reply.
export const claimsDocument = (reply: string, kind: 'proposal' | 'agreement') =>
  new RegExp(`${kind}.{0,40}(bhej (raha|rahe|diya|di)|sending|sent|ready|taiyar|below|neeche|👇)|(sending|here.?s|here is) .{0,20}${kind}`, 'i').test(reply);

// "Yes" to our own agreement question. \b does not work after Hindi or Bengali letters.
export const saysYes = (text: string) =>
  /^\s*(h+|ha+n?|haa+n?|hn+|hnn|yes|yess|yep|ok+|okay|ji|ji haan|haan ji|sure|bilkul|banao|bana do|kar do|हाँ|हां|জি|হ্যাঁ)(?![\p{L}\p{M}])/iu.test(text);

type Spec = { vendor: string; modules: readonly string[]; custom: readonly string[] };
// A new proposal needs a reason: they asked for it, the price changes, or a feature changed a while ago.
export function sendsProposal(before: Spec | null | undefined, next: Spec, input: { asked: boolean; named: boolean; recent: boolean }) {
  if (!before) return input.asked;
  if (input.named) return true;
  if (before.vendor !== next.vendor || `${before.modules}` !== `${next.modules}`) return true;
  return `${before.custom}` !== `${next.custom}` && !input.recent;
}
