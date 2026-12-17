// The last check before a message leaves: what the model wrote is not trusted on its own.
const allowedRupees = new Set([599]);
for (let modules = 1; modules <= 6; modules += 1) {
  // Single vendor 3,000 / 30,000; multi vendor 5,000 / 50,000.
  for (const base of [3_000, 30_000, 5_000, 50_000]) {
    allowedRupees.add(base * modules);
    allowedRupees.add((base * modules * 118) / 100);
  }
}

const demoPassword = 'Admin@123';

const scale: Record<string, number> = { k: 1_000, hazar: 1_000, thousand: 1_000, lakh: 100_000, lac: 100_000, crore: 10_000_000 };

// The figures a founder wrote, and each with GST added, which a quote to the customer may repeat.
export function amountsIn(text: string): Set<number> {
  const found = new Set<number>();
  for (const match of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(k\b|hazar|thousand|lakh|lac\b|crore)?/gi)) {
    const value = Number(match[1].replace(/,/g, '')) * (scale[(match[2] ?? '').toLowerCase()] ?? 1);
    found.add(value);
    found.add(Math.round(value * 118) / 100);
  }
  return found;
}

export function checkReply(reply: string, quoted: Set<number> = new Set()): string | null {
  if (!reply.trim()) return null;
  if (reply.length > 1_200) return 'reply is too long';
  if (/shotlin\.com/i.test(reply.replace(/shotlin_help@shotlin\.com/gi, ''))) return 'wrong website';
  // Sayan's rule: never tell a client no. Say we will check and come back instead.
  if (/not able to help|\bcan(no|')?t (share|provide|send|do|help|offer)\b|\bcannot\b|not possible|possible nahi|share nahi ka?r|nahi (kar|bhej|de) sakt|(korte|dite|pathate) parbo na|করতে পারব না|দিতে পারব না|नहीं (कर|दे|भेज) सकत/i.test(reply)) {
    return 'refusal wording';
  }
  for (const match of reply.matchAll(/(?:₹|\brs\.?\s?|\binr\s?)\s?(\d[\d,]*(?:\.\d+)?)(\s?(?:k\b|lakh|crore))?/gi)) {
    const unit = (match[2] ?? '').trim().toLowerCase();
    const value = Number(match[1].replace(/,/g, '')) * (unit === 'k' ? 1_000 : unit === 'lakh' ? 100_000 : unit === 'crore' ? 10_000_000 : 1);
    if (!allowedRupees.has(value) && !quoted.has(value)) return `price not in the price list: ${match[0].trim()}`;
  }
  for (const match of reply.matchAll(/password\s*(?:is|hai|:|=|-)+\s*(\S+)/gi)) {
    if (match[1].replace(/[.,)]+$/, '') !== demoPassword) return 'a password that is not the demo login';
  }
  if (/\b(upi id|ifsc|a\/c no|account number)\b\s*[:=-]\s*\S/i.test(reply)) return 'payment details';
  return null;
}
