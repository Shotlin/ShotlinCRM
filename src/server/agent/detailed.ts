import type { Decision } from './brain';
import { checkReply } from './guard';

function numbered(text: string) {
  return [...text.matchAll(/^\s*\*{0,2}(\d{1,2})[.)]\*{0,2}\s+\S/gm)].map((m) => Number(m[1]));
}
export function detailRequest(text: string) {
  const items = numbered(text);
  const questions = (text.match(/[?？]/g) ?? []).length;
  const ordered = items.length >= 2 && items.every((n, i) => n === i + 1);
  const detailed = questions >= 2 || (ordered && /\?|clarif|please explain|questions/i.test(text));
  const english = !/[ऀ-৿]|\b(?:kya|hai|hain|kaise|kitna|kab|chahiye|hoga)\b/i.test(text) && (text.match(/\b(?:what|will|are|can|please|how|is|why|does|when|which|the|my)\b/gi)??[]).length>=2;
  return { detailed, english, count: detailed && ordered ? items.length : 0 };
}
export function detailPrompt(count: number, english:boolean) {
  return `${english?'REQUIRED OUTPUT LANGUAGE: ENGLISH ONLY. No Hindi or Hinglish, including greeting and closing. Ignore earlier chat language. ':''}Answer the customer's questions in their latest language, in a single plain WhatsApp reply under 3200 characters. ${count ? 'Use exactly ' + count + ' numbered lines, 1. through ' + count + '. Match their order.' : 'Address each question separately.'} Do not resend or create a proposal, seek payment, book a call or ask onboarding questions. No extra followUp. Separate one-time and subscription terms. If a detail needs confirmation say so for that point only. Never invent fees, deadlines, guarantees or demo availability.`;
}
export function validateAnswer(d: Decision, allowed: Set<number>, request: ReturnType<typeof detailRequest>) {
  if (!request.detailed)
    return checkReply(d.reply, allowed) ?? (d.followUp ? checkReply(d.followUp, allowed) : null);
  const body = [d.reply, d.followUp].filter(Boolean).join('\n\n');
  if (!d.reply.trim()) return 'empty answer';
  const refusal = checkReply(body, allowed, 3900);
  if (refusal) return refusal;
  if(request.english && /[ऀ-৿]|\b(?:aap|aapke|aapka|aapko|hai|hain|hoga|hogi|karenge|rahega|nahi|milta|karna)\b/i.test(body))return 'answer in English';
  if (request.count) {
    const ids = numbered(body);
    if (ids.length !== request.count || !ids.every((n, i) => n === i + 1)) return 'missing numbered answers';
  }
  return null;
}

export const standardTerms = `For standard FullMart proposals only, apply the following when relevant. Do not override signed or negotiated terms. Testing build target 20 calendar days from signed agreement, advance and required inputs, outer window 30 days subject to changes or client delays. Store review is separate. Android apps may use the client's Google Play account. Business data belongs to the client. On subscription hosting and in-scope fixes are included while active, no source transfer. If asked about cancellation, use this exact English wording for English customers: For three months AFTER your subscription ends, you may request a usable export of your business data in writing. The data is deleted after that period. One-time purchase delivers source for apps, dashboard and website after final payment, perpetual own-business use and modification rights. Shotlin retains reusable platform code. No resale. Six months hosting and in-scope fixes from go-live, then client-paid hosting with free migration to own server. No fixed hosting renewal price. Maintenance thereafter ₹599 for each following year covers three services. No lifetime coverage. Client pays external fees including gateway, SMS OTP and registration. Confirm any unavailable module demos individually.`;
