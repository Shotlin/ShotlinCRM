import type { Decision, Turn } from './brain';
import { showcaseWithQuestion } from './showcase';
import { foodBusiness, language, texts } from './welcome';

// A founder writes on WhatsApp "send our details to +91…". The agent sends only fixed, approved texts:
// the welcome package, or an approved template when WhatsApp's 24-hour window is closed.
// Prices here must match docs/ai-brain/agent.md, and each text must pass the safety check.
export const products = ['grocery', 'restaurant', 'fullmart'] as const;
export type Product = (typeof products)[number];
export const INTRO_TAG = 'founder-intro:';

const SITE = 'https://shotlin.in/fullmart';

export const grocery = {
  hinglish: `*Grocery / Kirana app, simple mein samjhiye:*
• Customer aapki dukaan ke naam, logo aur colour wale app se phone par order karta hai
• Order seedha aapke Admin dashboard aur POS par aata hai, billing bhi wahin (free)
• Delivery wale ko order Delivery app par milta hai (ya Shiprocket se bhejiye)
• Website aur Admin dashboard se poora business aapke haath mein

Ek dukaan (single vendor): ₹30,000 one time ya ₹5,000 per month
Kai dukaan (multi vendor): ₹50,000 one time ya ₹5,000 per month
POS billing free. Aur module chahiye to har module +₹20,000 (ya +₹1,500 per month).
18% GST extra, setup fee zero, app 20 din mein ready.

Demo: ${SITE}

Sir, aapki dukaan kis city mein hai, aur ek dukaan ke liye chahiye ya kai dukaano ke liye?`,
  english: `*Grocery / Kirana app, in simple words:*
• Your customers order from an app with your shop's name, logo and colours
• Orders come straight to your Admin dashboard and POS, with billing included (free)
• Your delivery person gets the order in the Delivery app (or ship with Shiprocket)
• A website and an Admin dashboard to run the whole business

One shop (single vendor): ₹30,000 one time or ₹5,000 per month
Many shops (multi vendor): ₹50,000 one time or ₹5,000 per month
POS billing free. Each extra module +₹20,000 (or +₹1,500 per month).
18% GST extra, no setup fee, app ready in 20 days.

Demo: ${SITE}

Sir, which city is your shop in, and do you need it for one shop or many shops?`,
  bengali: `*Grocery / মুদি দোকানের app, সহজ করে বলি:*
• Customer আপনার দোকানের নাম, logo আর colour এর app থেকে phone এ order করবেন
• Order সোজা আপনার Admin dashboard আর POS এ আসবে, billing ও ওখানেই (free)
• Delivery এর লোক Delivery app এ order পাবেন (বা Shiprocket দিয়ে পাঠান)
• Website আর Admin dashboard থেকে পুরো business আপনার হাতে

একটা দোকান (single vendor): ₹30,000 one time বা ₹5,000 প্রতি মাসে
অনেক দোকান (multi vendor): ₹50,000 one time বা ₹5,000 প্রতি মাসে
POS billing ফ্রি। আরও module চাইলে প্রতিটা +₹20,000 (বা +₹1,500 প্রতি মাসে)।
18% GST আলাদা, setup fee নেই, app 20 দিনে ready।

Demo: ${SITE}

স্যার, আপনার দোকান কোন শহরে, আর একটা দোকানের জন্য চান নাকি অনেক দোকানের জন্য?`,
};

// The full package: company and FullMart details first, then the part about their business.
export function introPackage(product: Product, spoken: keyof typeof texts) {
  const t = texts[spoken];
  const second = product === 'grocery' ? grocery[spoken] : product === 'restaurant' ? t.second : showcaseWithQuestion(spoken);
  return { first: t.first, second };
}

// The first reply of someone a founder introduced: the full package, whatever they wrote.
export function introWelcome(tags: string[], turns: Turn[]): Decision | null {
  const tag = tags.find((value) => value.startsWith(INTRO_TAG));
  if (!tag) return null;
  const said = turns.filter((turn) => turn.from === 'customer').map((turn) => turn.text).join('\n');
  const named = tag.slice(INTRO_TAG.length) as Product;
  const product: Product = products.includes(named) ? (named === 'fullmart' && foodBusiness.test(said) ? 'restaurant' : named) : 'fullmart';
  const spoken = language(turns.filter((turn) => turn.from === 'customer').map((turn) => turn.text).find((text) => !text.startsWith('[')) ?? '');
  const pack = introPackage(product, spoken);
  return { reply: pack.first, followUp: pack.second, group: 'interested', handover: false, reason: `founder introduction (${product})`, costUsd: 0 };
}
