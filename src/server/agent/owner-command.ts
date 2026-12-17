// What a founder's WhatsApp message means. Pure, so it can be tested on its own.
const amountLike = /(?:₹|\brs\.?\s?)\s?\d|\b\d[\d,]{3,}\b|\b\d+(\.\d+)?\s?(k|lakh|lac|hazar|thousand)\b/i;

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
  if (openIds.length && amountLike.test(said) && !/[?？]/.test(said)) return { kind: 'confirm' };
  return { kind: 'ask' };
}
