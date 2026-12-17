import type { Decision, Turn } from './brain';
import { normalizeQuestion } from './cache';

// Answers written in advance for the messages most people send. They cost nothing and need no AI.
// Prices here must match docs/ai-brain/agent.md.
type Ready = { match: RegExp; firstOnly: boolean; reply: string; group: Decision['group']; handover?: boolean };

// Only the small talk is written in advance. Anything about their business goes to the AI.
const answers: Ready[] = [
  {
    match: /^$|^((ok|okay) )?(thanks|thank you|thank u|thanku|tq|dhanyavad|dhanyabad)( sir| so much)?$/,
    firstOnly: false,
    group: 'interested',
    reply: 'Welcome sir 🙏 Kuch bhi poochna ho to yahin likh dijiye. ',
  },
  {
    match: /^(hello|hello sir|namaste( sir)?|hi shotlin)$/,
    firstOnly: true,
    group: 'new',
    reply: 'Hello sir 🙏 Shotlin se baat ho rahi hai. Boliye, aap kis business ke liye app ya website soch rahe ho?',
  },
  {
    match: /^when are you open$/,
    firstOnly: false,
    group: 'interested',
    reply: 'Sir aap kabhi bhi message kar do, hum yahin hain. Aapka business kya hai aur kis city mein?',
  },
  {
    match: /^(call me|call|please call me|call kijiye|call karo)( sir)?$/,
    firstOnly: false,
    group: 'interested',
    reply: 'Ji sir zaroor, call karwa dete hain. Pehle bataiye: aapka business kya hai, kis city mein, aur kab se start karna hai?',
  },
];

export function readyReply(turns: Turn[]): Decision | null {
  const last = turns.at(-1);
  if (!last || last.from !== 'customer') return null;
  const question = normalizeQuestion(last.text);
  const first = !turns.some((turn) => turn.from === 'shotlin');
  const found = answers.find((answer) => answer.match.test(question) && (first || !answer.firstOnly));
  // Never send the same ready answer twice in one chat; the AI handles a repeat.
  if (!found || turns.some((turn) => turn.from === 'shotlin' && turn.text === found.reply.slice(0, 700))) return null;
  // A file or photo arrives as a "[...]" line: that needs the AI, not the thank-you answer.
  if (last.text.startsWith('[')) return null;
  return { reply: found.reply, group: found.group, handover: found.handover ?? false, reason: 'ready-made answer', costUsd: 0 };
}
