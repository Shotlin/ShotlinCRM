import type { Turn } from './brain';

// Haiku answers everyday chat. Sonnet takes the messages where a clumsy answer can lose the customer.
// Choosing is a plain text check, so it costs nothing.
const hard = new RegExp(
  [
    // money and negotiation
    'mehe?ng', 'mahang', 'expensive', 'costly', 'z?j?yada', 'kam kar', 'kam me', 'discount', 'budget', 'emi\\b', 'refund',
    // doubt and trust
    'trust', 'bharosa', 'vishwas', 'fraud', 'scam', 'fake', 'guarantee', 'pehle app', 'sure nahi', 'chalega ya',
    // contract, ownership, technical
    'agreement', 'contract', 'source code', 'ownership', 'custom', 'integrat', '\\bapi\\b', 'server',
    // comparing or complaining
    'difference', 'farak', 'compare', 'better than', 'blinkit', 'zepto', 'zomato', 'swiggy', 'problem', 'issue', 'dikkat', 'not working', 'kaam nahi', 'complain',
    // explaining plans and price properly
    'subscription', 'one ?time', 'monthly', 'kya (kya )?milega', 'include', 'samj',
    // what we can build: these need a knowledgeable answer
    'chat ?bot', 'whats ?app (bot|automation|ai)', '\\bbot\\b', '\\bai\\b', 'agent', 'automat', 'functionality', 'features?', 'can (you|u) (also )?(make|build|do|create|develop)', 'you (guys )?(also )?(can )?(make|build|develop)', 'bana (sakte|doge|dete)', 'banate ho', 'website', 'seo', 'software', '\\bpos\\b', 'বানাতে পার', 'বানান', 'बना (सकते|दोगे)',
    // Hindi and Bengali script
    'महंग', 'ज्यादा', 'भरोसा', 'समस्या', 'বেশি', 'ভরসা', 'সমস্যা',
  ].join('|'),
  'i',
);

// The customer's messages that have not been answered yet.
const newest = (turns: Turn[]) => {
  const lastReply = turns.map((turn) => turn.from).lastIndexOf('shotlin');
  return turns.slice(lastReply + 1).map((turn) => turn.text).join(' ');
};

export function pickModel(turns: Turn[], setting = process.env.AGENT_MODEL || 'auto'): string {
  if (setting !== 'auto') return setting;
  const text = newest(turns);
  const isAd = /^hi shotlin/i.test(text);
  const longOrMany = text.length > 160 || (text.match(/[?？]/g)?.length ?? 0) >= 2;
  return !isAd && (longOrMany || hard.test(text)) ? 'sonnet' : 'haiku';
}
