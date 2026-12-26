import { cancelsCall, wantsCallNow } from './call-wish';

export type AgentMode = 'off' | 'shadow' | 'test' | 'auto';

export const agentMode = (): AgentMode => {
  const value = process.env.AGENT_MODE;
  return value === 'shadow' || value === 'test' || value === 'auto' ? value : 'off';
};

const digits = (value: string) => value.replace(/\D/g, '');

// In test mode only the listed numbers get a real answer; everyone else is only logged.
export function sendsTo(mode: AgentMode, phone: string, testPhones = process.env.AGENT_TEST_PHONES ?? '') {
  if (mode === 'auto') return true;
  if (mode !== 'test') return false;
  return testPhones.split(',').map(digits).filter(Boolean).includes(digits(phone));
}

export const isAutoReply = (text: string) =>
  /thank you for (contacting|reaching out)|thanks for reaching out|we.?re unavailable|will (respond|get back to you) (as soon|shortly)|out of office|automated (message|reply)|your ticket|not monitoring this chat|welcome to .{0,30}official|opted-out of your/i.test(text);

export type QuietInput = {
  tags: string[];
  isLatest: boolean;
  lastHumanReplyAt: Date | null;
  repliesLastHour: number;
  now: Date;
  pauseHours: number;
  text?: string;
};

// Why the agent stays silent, or null when it should answer.
export function whyQuiet(input: QuietInput): string | null {
  if (!input.isLatest) return 'a newer message will be answered instead';
  if (input.tags.includes('agent-off')) return 'agent is off for this chat';
  // Another business's auto-reply: answering it would loop. A person's message is always answered.
  if (isAutoReply(input.text ?? '')) return 'an automatic message';
  if (input.lastHumanReplyAt && input.now.getTime() - input.lastHumanReplyAt.getTime() < input.pauseHours * 3_600_000) {
    return 'a person is handling this chat';
  }
  if (input.repliesLastHour >= 8) return 'too many replies in one hour';
  return null;
}

const HOUR = 3_600_000;

// When a silent customer is chased: once at most during the open chat, never at night.
export function dueFollowUp(input: { now: Date; lastOutboundAt: Date; lastInboundAt: Date; sent: number }) {
  const istHour = new Date(input.now.getTime() + 5.5 * HOUR).getUTCHours();
  if (istHour < 9 || istHour >= 21) return false;
  const hoursLeft = 24 - (input.now.getTime() - input.lastInboundAt.getTime()) / HOUR;
  const quietFor = (input.now.getTime() - input.lastOutboundAt.getTime()) / HOUR;
  if (hoursLeft < 0.5) return false;
  return input.sent === 0 && quietFor >= 3;
}

// The customer wants to start, meet or talk: time to stop asking and get a founder on it.
const readyWords = /this month|is+ mahine|इस महीने|এই মাসে|this week|is hafte|next week|start (kar|karn|krn|karte|karenge)|shuru (kar|karn|krn)|kaj (shuru|chalu)|meeting|google meet|g ?meet|call (me|now|kar|kr|kijiye|karo|back|koro)|(abhi|aaj|kal) .{0,15}(call|baat)|baat (kar(ni|na|sakte|te)|karni)|(talk|connect) (now|today|tomorrow)|\b\d{1,2} ?(baje|am\b|pm\b|টায়)|ready (to|hu|hoon|ho)\b|advance|payment kar|মিটিং|কল কর|मीटिंग|कॉल कर/i;
const refusal = /not interested|nahi (karna|chahiye|krna)|don'?t call|no call|call mat/i;

// "I will tell you later" or "maybe in future" is a polite wait, not a lead to call now.
const deferral = /in (the )?future|later on|baad (me|mein)|abhi nahi|not (right )?now|let you know|i.?ll (tell|inform)|bata(unga|ta hu|enge|dunga|ayenge)|pore (janab|bolb)|jani(ye )?debo|janachh?i|জানাচ্ছি|জানাবো|পরে|बाद में|बताऊंगा|बताएंगे|अभी नहीं/i;

export const isDeferral = (text: string) => deferral.test(text);
export const readyToTalk = (text: string) => readyWords.test(text) && !refusal.test(text) && !deferral.test(text);

// The customer asks for a person, a call or a meeting in plain words. A founder hears of it whatever the
// AI makes of the message. Questions about calls inside THEIR app are not about us.
const people = '(?:founders?|owner|sayan|souvik|ceo|manager|human|person|someone|anyone|representative|insaan|aadmi|फाउंडर|मालिक|মালিক|সায়ন)';
const talk = '(?:talk|speak|connect|discuss|meet|meeting|call|baa?t|बात|কথা)';
const person = new RegExp(`(?<![\\p{L}])${talk}(?![\\p{L}]).{0,30}${people}|(?<![\\p{L}])${people}(?![\\p{L}]).{0,25}(?<![\\p{L}])${talk}(?![\\p{L}])`, 'iu');
const meet = /\b(call|phone) (me|us)\b|\b(need|want|have) (a )?(call|meeting)\b|\b(call|meeting) (per|pe|par) (discuss|baa?t)|\b(arrange|fix|schedule|set ?up|book)\b.{0,10}\b(call|meeting)\b|\b(call|meeting)\b.{0,6}\b(fix|arrange|schedule)|\bcome (on|to|for) .{0,10}(call|meet)|\bcan (you|we) .{0,12}\b(call|talk|meet|join)\b|meet\.google\.com\/|zoom\.us\/j|customer? ?care|\b(come and|let'?s) meet\b|\bmeet\b.{0,12}\boffice|\bare you (free|available) at\b|number .{0,20}\bbaa?t\b/i;
const theirProduct = /\b(app|website|dashboard|panel) (me|mein|in|ke andar)\b|feature|option|button|i(['’]?ll| will) (call|message)/i;

export const asksForPerson = (text: string) =>
  !text.startsWith('[') && (person.test(text) || meet.test(text) || wantsCallNow(text)) && !theirProduct.test(text) && !refusal.test(text) && !cancelsCall(text);
