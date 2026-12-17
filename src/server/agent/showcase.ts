// The founder's client showcase, sent once to people who want a shop or e-commerce app. Written by
// Sayan; keep the wording. Its demo login is public on purpose.
export const SHOWCASE = `*Shotlin | Client Project Showcase – Dealkr*

We are pleased to share one of our successfully developed client projects, showcasing our expertise in end-to-end custom application development.

1. E-commerce Website
🔗 https://dealkr.com/home

2. Customer Application
🔗 https://play.google.com/store/apps/details?id=com.dealkr.app

3. Vendor Application
🔗 https://play.google.com/store/apps/details?id=com.dealkr.dealkr_vendor

*Demo Access*
• Mobile Number: 9000000001
• OTP: 123456

We can develop a fully customised solution tailored to your business requirements.

Developed by Shotlin
🌐 https://shotlin.in`;

const questions = {
  hinglish: 'Sir, aap kis city se hain, business kya hai, aur single vendor (ek dukaan) chahiye ya multi vendor (kai dukaan)?',
  english: 'Sir, which city are you in, what is your business, and do you need single vendor (one store) or multi vendor (many shops)?',
  bengali: 'স্যার, আপনি কোন শহরে, আপনার ব্যবসাটা কী, আর single vendor (একটা দোকান) চান নাকি multi vendor (অনেক দোকান)?',
};

export const showcaseWithQuestion = (language: keyof typeof questions) => `${SHOWCASE}\n\n${questions[language]}`;

const shop = /e-?commerce|\becom\b|flipkart|amazon|meesho|\bdu[ck]+aan|\bdukan|दुकान|দোকান|\bshop(s|ping)?\b|\bstore\b|market ?place|local (shops|vendors)|electronic|gadget|mobile app/i;

// "Play Store" and "App Store" are not shops.
export const asksForShop = (text: string) => shop.test(text.replace(/\b(play|app) ?store\b/gi, ''));
