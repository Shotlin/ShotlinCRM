import type { Decision, Turn } from './brain';
import { showcaseWithQuestion } from './showcase';

// Sayan's rule: every new enquiry gets two messages straight away. First the FullMart package, then the
// single restaurant system for food businesses, or the Dealkr client showcase for everyone else, with
// one question. Written in advance, so prices and links are always right.
// Prices here must match docs/ai-brain/agent.md, and each message must pass the safety check.
const SITE = 'https://shotlin.in/fullmart';
const APK = 'https://crm.shotlin.in/downloads/FullMart-demo.apk';
const RESTAURANT_APK = 'https://crm.shotlin.in/downloads/ApnaDhaba-restaurant.apk';
const RESTAURANT_LINKS = 'https://restaurant.agnixstudio.com';
const DASHBOARD = 'https://dash.restaurant.agnixstudio.com';
const LOGIN = 'Login: admin@poply.local\nPassword: Admin@123';

export const texts = {
  hinglish: {
    first: `Hello sir 🙏 Shotlin, Kolkata se. Aapke apne naam, logo aur colour ka app banate hain.

*FullMart: 6 business, jo chahiye wo lijiye*
• Grocery  • Food (Zomato jaisa)  • Shop (e-commerce)
• Services (Urban Company jaisa)  • Medical  • Rides (Rapido jaisa)

*Milega:* Customer app (Android + iPhone), Website, Admin dashboard, POS billing (free), Delivery app. Multi vendor mein har dukaan ka Vendor app bhi

*1) Monthly plan* (kiraye jaisa)
• ₹5,000 per month (single ya multi vendor), har extra module +₹1,500
• Code aur server hum sambhalte hain

*2) One time* (khareedne jaisa)
• Single vendor ₹30,000, multi vendor ₹50,000, har extra module +₹20,000
• Source code aur ownership aapki, server 6 mahine free

Monthly se shuru karke, business badhne par baaki one-time amount dekar app apna kar sakte hain.

18% GST extra, setup fee zero. Dono me custom app 20 din ke andar.

Demo: ${SITE}
Android app (180 MB, Wi-Fi par): ${APK}`,
    second: `*Sirf apna restaurant / cafe / cloud kitchen hai?* Uske liye poora system:
• Customer app aur website
• POS billing, kitchen screen, owner dashboard

₹5,000 per month ya ₹30,000 one time (+18% GST)

Android app (37 MB): ${RESTAURANT_APK}
Website: ${RESTAURANT_LINKS}
POS / dashboard: ${DASHBOARD}
${LOGIN}
(Demo order karein to "pay on delivery" chuniye)

Sir, aap kis city se hain, business kya hai, aur single vendor (ek dukaan) chahiye ya multi vendor (kai dukaan)?`,
  },
  english: {
    first: `Hello Sir 🙏 This is Shotlin, Kolkata. We build the app under your own name, logo and colours.

*FullMart: 6 businesses, take what you need*
• Grocery  • Food (like Zomato)  • Shop (e-commerce)
• Services (like Urban Company)  • Medical  • Rides (like Rapido)

*You get:* Customer app (Android + iPhone), Website, Admin dashboard, POS billing (free), Delivery app. Multi vendor also gets a Vendor app for every shop

*1) Monthly plan* (like renting)
• ₹5,000 per month (single or multi vendor), each extra module +₹1,500
• We maintain the code and the server

*2) One time* (like buying)
• Single vendor ₹30,000, multi vendor ₹50,000, each extra module +₹20,000
• Source code and ownership are yours, server free 6 months

You can start monthly, and when your business grows, pay the remaining one-time amount and own the app.

18% GST extra, no setup fee. In both plans your custom app is delivered within 20 days.

Demo: ${SITE}
Android app (180 MB, use Wi-Fi): ${APK}`,
    second: `*Only your own restaurant / cafe / cloud kitchen?* A complete system for it:
• Customer app and website
• POS billing, kitchen screen, owner dashboard

₹5,000 per month or ₹30,000 one time (+18% GST)

Android app (37 MB): ${RESTAURANT_APK}
Website: ${RESTAURANT_LINKS}
POS / dashboard: ${DASHBOARD}
${LOGIN}
(If you try a demo order, choose "pay on delivery")

Sir, which city are you in, what is your business, and do you need single vendor (one store) or multi vendor (many shops)?`,
  },
  bengali: {
    first: `নমস্কার স্যার 🙏 Shotlin, কলকাতা থেকে বলছি। আপনার নিজের নাম, logo আর colour এর app বানাই।

*FullMart: ৬টা business, যেটা দরকার সেটা নিন*
• Grocery  • Food (Zomato র মতো)  • Shop (e-commerce)
• Services (Urban Company র মতো)  • Medical  • Rides (Rapido র মতো)

*পাবেন:* Customer app (Android + iPhone), Website, Admin dashboard, POS billing (ফ্রি), Delivery app। Multi vendor এ প্রতিটা দোকানের Vendor app ও

*1) Monthly plan* (ভাড়ার মতো)
• ₹5,000 প্রতি মাসে (single বা multi vendor), প্রতিটা extra module +₹1,500
• Code আর server আমরা দেখি

*2) One time* (কেনার মতো)
• Single vendor ₹30,000, multi vendor ₹50,000, প্রতিটা extra module +₹20,000
• Source code আর ownership আপনার, server ৬ মাস ফ্রি

Monthly দিয়ে শুরু করে, business বাড়লে বাকি one-time টাকা দিয়ে app নিজের করে নিতে পারবেন।

১৮% GST আলাদা, setup fee নেই। দুটোতেই ২০ দিনের মধ্যে custom app।

Demo: ${SITE}
Android app (180 MB, Wi-Fi তে): ${APK}`,
    second: `*শুধু নিজের restaurant / cafe / cloud kitchen?* তার জন্য পুরো system:
• Customer app আর website
• POS billing, kitchen screen, owner dashboard

₹5,000 per month বা ₹30,000 one time (+১৮% GST)

Android app (37 MB): ${RESTAURANT_APK}
Website: ${RESTAURANT_LINKS}
POS / dashboard: ${DASHBOARD}
${LOGIN}
(Demo order করলে "pay on delivery" বেছে নিন)

স্যার, আপনি কোন শহরে, আপনার ব্যবসাটা কী, আর single vendor (একটা দোকান) চান নাকি multi vendor (অনেক দোকান)?`,
  },
};

const wantsCall = /\bcall\b|कॉल|কল করুন/i;
// Someone looking for work or selling to us is answered by the AI, not sent a sales package.
const notABuyer = /\bjob\b|vacancy|hiring|internship|freelanc|video editor|looking for (new )?work|resume|portfolio i|i can get you|play console|console account|developer account|organi[sz]ation (fresh )?account|fresh (personal|organi[sz]ation|account)|available (console )?account/i;

export const foodBusiness = /restaurant|cafe|hotel|dhaba|kitchen|bakery|food|khana|খাবার|রেস্তোরাঁ|रेस्टोरेंट/i;

export const language = (text: string): keyof typeof texts =>
  /[ঀ-৿]/.test(text) ? 'bengali' : /^(hi shotlin|what is included|is this for|can i |i am |i'm |i want |i need |can you )/i.test(text.trim()) ? 'english' : 'hinglish';

export function welcomeFor(turns: Turn[]): Decision | null {
  const last = turns.at(-1);
  if (!last || last.from !== 'customer' || turns.some((turn) => turn.from === 'shotlin')) return null;
  const said = turns.map((turn) => turn.text).join('\n');
  if (notABuyer.test(said)) return null;
  const spoken = language(turns.map((turn) => turn.text).find((text) => !text.startsWith('[')) ?? last.text);
  const t = texts[spoken];
  const second = foodBusiness.test(said) ? t.second : showcaseWithQuestion(spoken);
  // A call is not offered here: the next replies first find out whether they are serious.
  const keen = wantsCall.test(said) || /\bFM-[0-9A-F]{6,}/i.test(said);
  return { reply: t.first, followUp: second, group: keen ? 'premium' : 'new', handover: false, reason: 'new client welcome', costUsd: 0 };
}
