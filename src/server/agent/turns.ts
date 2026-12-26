import type { Turn } from './brain';

export type ChatRow = { direction: string; kind: string; body: string; file?: string | null };

// The registration certificate is downloaded from the GST portal with a name like AA1908240126338_RC04092024.pdf.
const fileMeaning = (file: string) => (/^AA\d{10,}[A-Z]?_RC|gst/i.test(file) ? 'our GST registration certificate (company details)' : file);

export function toTurn(row: ChatRow): Turn {
  const text =
    row.kind === 'text' ? row.body
    : row.direction === 'inbound' ? `[${row.kind} you cannot open] ${row.body}`
    : `[our team sent a ${row.kind}${row.file ? `: ${fileMeaning(row.file)}` : ''}] ${row.body}`;
  // Our own messages are kept longer, so the welcome package's links and question are still seen.
  return { from: row.direction === 'inbound' ? 'customer' : 'shotlin', text: text.slice(0, row.direction === 'inbound' ? 4_096 : 1_400) };
}

const acknowledgement = /^[\s\p{Extended_Pictographic}]*((ok+|okay|ji|hm+|accha|acha|achha|thik ?(ache|hai)|theek hai|bujhlam|bujhechi|understood|done|noted|good|nice|sure|fine)( (sir|da|bhai))?[\s.!\p{Extended_Pictographic}]*)+$/iu;

const emojiOnly = /^[\s\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]+$/u;

// A bare "ok" means the last thing is settled: the reply must move the deal on, not explain it again.
export const isAcknowledgement = (text: string) => acknowledgement.test(text) || emojiOnly.test(text);

// After "yes" or "sure" to something we only stated (not asked), the chat is finished: say nothing more.
export function isClosed(turns: Turn[]) {
  const last = turns.at(-1);
  const ours = [...turns].reverse().find((turn) => turn.from === 'shotlin');
  return Boolean(last && ours && last.from === 'customer' && isAcknowledgement(last.text) && !/[?？]/.test(ours.text));
}

export const readyTask =
  'The customer wants to start, meet or talk. If they asked something, answer it first in one line. If the chat does not yet show their business and when they want to start, and you have not asked before, ask those two in one short message, set ready false and fix no call yet. Otherwise set ready true: confirm an exact call time they gave or accepted, or ask only for the time with an exact choice.';

// Keeps the agent from asking for a call again and again.
export function callRules(turns: Turn[], deferred: boolean, wantsTalk: boolean): string {
  const offered = turns.some((turn) => turn.from === 'shotlin' && /\bbaje\b|call karein|call now|call karu|\d ?(am|pm)\b|কল করব/i.test(turn.text));
  if (wantsTalk) return '';
  if (deferred) return ' They want time: reply in one warm line, do not offer or ask about a call.';
  return offered ? ' A call was already offered in this chat: do not offer or ask about a call again unless they ask.' : '';
}

// After a founder has spoken with them, the agent must not act as if the call is still to come.
export function callDone(outcome: string | null | undefined, at: Date | null | undefined, note: string, proposal?: string | null): string {
  if (outcome !== 'talked' || !at) return '';
  const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(at);
  const told = note.replace(/\s+/g, ' ').trim().slice(0, 600);
  const sent = proposal === 'sent' ? ' The founder has sent them the proposal.' : proposal === 'wanted' ? ' They want a proposal: set proposal "send" once you know their modules and single or multi vendor.' : '';
  return `${sent} A founder already spoke with this customer on a call (recorded ${when}). Do not say a founder will call and do not offer or confirm that call again; only fix a new call if they ask for one.${told ? ` Team notes from the call, private, never quote them: ${told}` : ''}`;
}

// Once the call is done, the model may still read the old "call now" out of the chat. Only a fresh
// request, or a clearly later time, counts as wanting another call.
export function wantsAnotherCall(talked: boolean, asked: boolean, at: Date | null | undefined, now = new Date()): boolean {
  return !talked || asked || Boolean(at && at.getTime() > now.getTime() + 15 * 60_000);
}

export function taskFor(turns: Turn[]): string | undefined {
  const last = turns.at(-1);
  const answeredBefore = turns.some((turn) => turn.from === 'shotlin');
  if (!last || last.from !== 'customer' || !answeredBefore || !(acknowledgement.test(last.text) || emojiOnly.test(last.text))) return undefined;
  return 'The customer answered yes or ok. If our last message proposed a call time, they accepted it: confirm that exact time in one short line and ask nothing. Otherwise that topic is closed: do not explain it again, write one short line that moves forward with one question.';
}
