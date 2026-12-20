// What a founder's WhatsApp message means. Pure, so it can be tested on its own.
const amountLike = /(?:₹|\brs\.?\s?)\s?\d|\b\d[\d,]{3,}\b|\b\d+(\.\d+)?\s?(k|lakh|lac|hazar|thousand)\b/i;
// A phone number: a "+" with digits, or 10 or more digits (spaces and dashes allowed inside).
const phoneLike = /\+\s?\d[\d\s-]{6,16}\d|\b\d[\d\s-]{8,16}\d\b/g;

// Phone numbers written in a founder's message, as +<country><number>. Ten digits mean India.
export function phonesIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.match(phoneLike) ?? []) {
    const digits = match.replace(/\D/g, '');
    if (digits.length === 10 && /^[6-9]/.test(digits)) found.add(`+91${digits}`);
    else if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) found.add(`+91${digits.slice(1)}`);
    else if (digits.length >= 11 && digits.length <= 15 && (match.trim().startsWith('+') || digits.startsWith('91'))) found.add(`+${digits}`);
  }
  return [...found];
}

// Only runs of 10 or more digits are taken out, so "3000 4000" stays a price.
const withoutPhones = (text: string) => text.replace(phoneLike, (match) => (match.replace(/\D/g, '').length >= 10 ? ' ' : match));

export type OwnerCommand =
  | { kind: 'price'; id: number; answer: string }
  | { kind: 'confirm' }
  | { kind: 'ignore' }
  | { kind: 'ask' };

export function ownerCommand(text: string, openIds: number[]): OwnerCommand {
  const said = text.trim();
  const tagged = said.match(/^#\s?(\d{1,6})\b[\s:.,-]*([\s\S]*)$/);
  if (tagged && tagged[2].trim()) return { kind: 'price', id: Number(tagged[1]), answer: tagged[2].trim() };
  if (/^(ok+|okay|ji|done|thik|haan?|yes|noted|👍)[\s.!]*$/iu.test(said)) return { kind: 'ignore' };
  // Only "#number" ever sends. A price without it gets a reminder, so chit chat never reaches a customer.
  // A phone number is not a price.
  if (openIds.length && amountLike.test(withoutPhones(said)) && !/[?？]/.test(said)) return { kind: 'confirm' };
  return { kind: 'ask' };
}
