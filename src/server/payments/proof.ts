// Pure rules for payment claims.
const paidWords = /(payment|paisa|paise|amount|rupees?|rs|₹)? ?(kar ?(diya|di|dia)|ho ?gaya|bhej ?(diya|di)|done|sent|paid|transfer(red)?)\b|^paid\b|i have paid|पेमेंट (कर दिया|हो गया)|भेज दिया/i;
const notPaid = /nahi|nhi|not|kab|kaise|kar ?(dunga|denge|doonga)|karunga|karenge|later|kal\b|\?|नहीं|करूंगा/i;

export const saysPaid = (text: string) => paidWords.test(text) && /pay|paisa|paise|amount|₹|rs|rupee|transfer|paid|पेमेंट|पैसा/i.test(text) && !notPaid.test(text);

// "#P12 yes 2950" or "#P12 no" from a founder.
export function founderDecision(text: string): { id: number; approve: boolean; amount: number | null } | null {
  const match = text.trim().match(/^#\s?p(\d+)\s+(yes|ok|approve|approved|haan|ha|no|nahi|reject)\b[\s:₹rs.]*([\d,]+)?/i);
  if (!match) return null;
  const approve = !/^(no|nahi|reject)$/i.test(match[2]);
  return { id: Number(match[1]), approve, amount: match[3] ? Number(match[3].replace(/,/g, '')) : null };
}

// Paise before 18% GST, such that tax and rounding give back what was paid.
export const beforeGst = (rupees: number) => Math.round((rupees * 100 * 100) / 118);
