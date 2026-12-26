// Read-only answers for the phone. Keep service terms aligned with the FullMart
// agreement sections 4, 6 and 7. Never turn capacity targets into a throughput SLA.
const answers = {
  identity: [
    'मैं Shotlin का कॉलिंग मेंबर अर्जुन बोल रहा हूँ।',
    'This is Arjun from the Shotlin calling team.',
  ],
  automation: [
    'हाँ, मैं Shotlin की कॉलिंग टीम का AI असिस्टेंट अर्जुन हूँ।',
    'Yes, I’m Arjun, the AI assistant on the Shotlin calling team.',
  ],
  publishing: [
    'Subscription में भी app आपके Google Play account पर डाल सकते हैं। आप चाहें तो हमारे account पर बिना extra fee के publish कर देंगे।',
    'Even on subscription, we can publish under your Google Play account or use ours at no extra cost.',
  ],
  apple: [
    'iPhone app के लिए आपका अपना Apple Developer account चाहिए। इसकी membership साल की 99 US dollars है।',
    'For iPhone you need your own Apple Developer account. Membership is 99 US dollars a year.',
  ],
  play_fee: [
    'अपने Google Play account की registration fee एक बार 25 US dollars है। हमारे account से publish करने की अलग fee नहीं है।',
    'Your Google Play registration costs 25 US dollars once. Publishing through our account is free.',
  ],
  hosting: [
    'Subscription चालू रहने तक server हम संभालते हैं। One time plan में छह महीने बाद server आप खरीदेंगे, हम setup और migration free में करेंगे।',
    'Hosting is included while subscribed. On the one-time plan, you buy the server after six months and we migrate it for free.',
  ],
  server_budget: [
    'अपना server लेने पर Hostinger KVM 4 एक option है। उसका खर्च plan की अवधि, offer और renewal rate पर निर्भर है।',
    'Hostinger KVM 4 is one option for your own server. The cost depends on the term, offer and renewal rate.',
  ],
  users: [
    'Subscription का लक्ष्य रोज़ दस से बीस हज़ार users है। One time में लक्ष्य रोज़ दस हज़ार या उससे ज़्यादा users है।',
    'Our launch target is ten to twenty thousand daily users on subscription, and at least ten thousand on the one-time plan.',
  ],
  orders: [
    'रोज़ दस से बीस हज़ार orders का लक्ष्य हो तो peak hour का load test करना होगा। सबसे व्यस्त घंटे में कितने orders आते हैं?',
    'For a target of ten to twenty thousand daily orders, we need to load-test the peak. How many orders arrive in your busiest hour?',
  ],
  third_party: [
    'अलग से अपने store accounts, OTP messages और domain का खर्च हो सकता है। Payment gateway और maps की free limit के बाद की usage भी देखनी होगी।',
    'Your store accounts, OTP messages and domain can cost extra. Gateway charges and maps usage above the free allowance may also apply.',
  ],
  otp_options: [
    'OTP के दो तरीके हैं। WhatsApp Business पर approved template से message जाता है। SMS के लिए DLT registration और अलग credits चाहिए।',
    'You can use an approved WhatsApp authentication template, or register for DLT and buy SMS credits.',
  ],
  otp: [
    'आपके WhatsApp Business account से OTP के लिए approved template चाहिए। शुरुआत में पाँच सौ से एक हज़ार रुपये का budget रख सकते हैं, गिनती message rate पर निर्भर है।',
    'WhatsApp OTPs need an approved template on your business account. Budget five hundred to one thousand rupees to start. The count depends on the message rate.',
  ],
  sms: [
    'SMS के लिए DLT registration का अंदाज़ा पाँच हज़ार रुपये plus tax है। फिर 2Factor जैसे provider पर template approve कराकर SMS credits लेने होंगे।',
    'For SMS, budget about five thousand rupees plus tax for DLT registration. Then approve the template and top up SMS credits with a provider such as 2Factor.',
  ],
  clients: [
    'हम अब तक 87 से ज़्यादा clients के projects deliver कर चुके हैं।',
    'We’ve delivered projects for over 87 clients.',
  ],
  delivery: [
    'सर, काम शुरू होने के बाद आम तौर पर बीस से तीस दिन लगते हैं। बीस दिन में testing build देने का लक्ष्य है। Store approval का समय अलग है।',
    'Plan for twenty to thirty days from kickoff. We aim for a test build in twenty days. Store review takes additional time.',
  ],
  design: [
    'हम किसी दूसरे app पर आपका नाम लगाकर नहीं देते। पहले आपकी ज़रूरतों का sketch बनाते हैं, फिर FullMart पर आपके brand के हिसाब से design और पूरा order flow तैयार करते हैं।',
    'We start with a sketch of how your business works. We tailor the FullMart design, branding and ordering flow to you instead of renaming another app.',
  ],
  store_review: [
    'Google Play एक जैसे apps को repetitive content मानकर reject कर सकता है। इसलिए आपके app का design और काम आपके business के हिसाब से रखते हैं।',
    'Google Play can reject repetitive apps. We tailor the design and customer experience to your business. Google decides approval.',
  ],
  maps: [
    'हम Ola Maps इस्तेमाल करते हैं। हर eligible API पर महीने में एक लाख तक units free हैं। एक ग्राहक के एक order में कई requests लग सकती हैं।',
    'We use Ola Maps. Each eligible API includes a hundred thousand monthly usage units. One customer order can use several requests.',
  ],
  map_cost: [
    'Free limit के बाद rate API के हिसाब से लगता है। जैसे Directions Basic पर अगली slab में करीब दस पैसे प्रति request। आपके orders देखकर budget निकाल सकते हैं।',
    'Beyond the allowance, rates vary by API. Directions Basic is about ten paise a request in the next tier. We can estimate usage from your order volume.',
  ],
  map_quota: [
    'Limit के पास आने पर usage और paid plan देखेंगे। दो accounts बदलकर extra free quota या बिना रुकावट service का वादा नहीं करूँगा।',
    'We can plan paid usage before the limit. Switching accounts is not a reliable way to budget for uninterrupted service.',
  ],
  website: [
    'सिर्फ़ single page website का अंदाज़ा पंद्रह से बीस हज़ार रुपये है। आपको सिर्फ़ business की जानकारी दिखानी है या online orders भी लेने हैं?',
    'A standalone single-page site is roughly fifteen to twenty thousand rupees. Is it for information only or should it take orders too?',
  ],
  included_site: [
    'FullMart के दोनों plans में customer website शामिल है। अलग single page website का estimate उस पर लागू नहीं होता।',
    'Both FullMart plans include the customer website. The standalone single-page estimate does not apply to it.',
  ],
  pos: [
    'Retail POS में counter billing, GST और stock आपके app से जुड़े रहेंगे। Multi vendor में हर दुकान को अपना POS मिलता है। Printer और scanner अलग से लेने होंगे।',
    'The retail POS connects GST billing and inventory to the app. Each partner shop gets its own POS. Printers and scanners cost extra.',
  ],
  vendor: [
    'हर partner दुकान को अपना vendor app मिलता है। उसमें orders, stock, billing और खाता एक जगह संभाल सकते हैं।',
    'Each partner shop gets a vendor app to manage orders, stock, billing and its ledger in one place.',
  ],
  vendor_voice: [
    'बोलकर काम करने का option आपकी ज़रूरत के हिसाब से तय करेंगे। दुकानदार को आवाज़ से stock बदलना है या bill बनाना है?',
    'We can scope voice controls around the shop’s workflow. Should sellers update stock by voice or create bills?',
  ],
  support: [
    'Subscription चालू है तो server और maintenance हम संभालते हैं। One time में पहले छह महीने free हैं, फिर साल के पाँच सौ निन्यानवे रुपये में तीन servicing मिलती हैं।',
    'We manage hosting and maintenance during the subscription. The one-time plan includes six months of maintenance, then three services for five hundred ninety-nine rupees a year.',
  ],
  vendor_income: [
    'आप चाहें तो हर दुकान से POS के लिए महीने के दो सौ से तीन सौ रुपये का plan रख सकते हैं। पहले कुछ दुकानों से पूछिए कि उनके लिए ये कितना उपयोगी है।',
    'You could test a POS subscription at two to three hundred rupees per shop per month. Ask a few sellers what they would pay for first.',
  ],
  plans: [
    'Subscription में hosting और maintenance शामिल हैं। One time में पूरा payment होने पर source code आपका है और छह महीने बाद server आप लेंगे।',
    'The subscription covers hosting and maintenance. With a one-time purchase you get source code after full payment and arrange hosting after six months.',
  ],
  onboarding: [
    'पहले दो दुकानों का छोटा pilot कीजिए। उनकी price list डालिए, एक test order चलाइए, फिर बाकी दुकानों को उसका demo दिखाइए।',
    'Start with two shops. Add their prices and run a test order, then use that demo to bring the other shops on board.',
  ],
  service_pos: [
    'Restaurant के लिए restaurant POS और pharmacy के लिए medical POS मिलता है। Billing app से जुड़ी रहती है, hardware अलग से लेना होता है।',
    'We provide a restaurant POS for food businesses and a medical POS for pharmacies. Billing connects to the app. Hardware is separate.',
  ],
  marketplace_growth: [
    'पहले एक इलाके की कुछ दुकानें जोड़िए और हर order पर commission तय कीजिए। Delivery में तीस रुपये लेने पर rider का खर्च काटकर कितना बचेगा?',
    'Start with a few shops in one neighbourhood and agree on a commission per order. On a thirty-rupee delivery fee, how much is left after paying the rider?',
  ],
  shop_growth: [
    'अपने regular customers को billing के समय दोबारा order करने का link दीजिए। एक हफ़्ते बाद देखिए कितने ग्राहक फिर से order करते हैं।',
    'Give regular customers a reorder link at checkout. Check how many come back the following week.',
  ],
  advertising: [
    'जब regular users बन जाएँ, local brands को sponsored offers दिखाने का option दे सकते हैं। हर offer का अलग coupon रखिए ताकि sale माप सकें।',
    'Once customers return regularly, try clearly labelled sponsored offers with local brands. Use a different coupon for each to measure sales.',
  ],
  timing: [
    'ठीक है, आप अपने समय से शुरू कीजिए। अभी कोई और जानकारी चाहिए?',
    'Of course, take your time. Is there anything else you’d like to know?',
  ],
} as const;

export const factTopics = [...Object.keys(answers), 'portfolio'];
export const hindiCaller = (text: string) => /[\u0900-\u097f]|\b(?:aap|aapka|kaun|kon|kya|kiska|kitn[aei]|hai|hoga|rahe|mein|mera|baad|kaise|khar[ch]+a)\b/i.test(text);

export function lookupCallFact(topic: string, callerText: string, demoSent = false, practice = false) {
  const hi = hindiCaller(callerText);
  if (topic === 'clients') {
    const proof = lookupPortfolio(hi, demoSent, practice);
    return answers.clients[hi ? 0 : 1] + ' ' + proof;
  }
  if (topic === 'portfolio') return lookupPortfolio(hi, demoSent, practice);

  // Provider offers change. Expire this dated example rather than quoting it indefinitely.
  if (topic === 'server_budget' && Date.now() < Date.parse('2027-01-20T00:00:00Z')) {
    return hi
      ? 'Hostinger KVM 4 का उदाहरण लें तो चौबीस महीने के offer पर करीब ग्यारह सौ रुपये महीना पड़ता है। पूरा payment पहले है, renewal अलग होगा।'
      : 'One Hostinger KVM 4 offer works out to about eleven hundred rupees per month, prepaid for two years. Renewal costs extra.';
  }
  if (!Object.hasOwn(answers, topic)) return null;
  return answers[topic as keyof typeof answers][hi ? 0 : 1];
}

function lookupPortfolio(hi: boolean, demoSent: boolean, practice: boolean) {
  if (demoSent) return hi ? 'Dealkr का project demo आपके WhatsApp पर भेजा गया था। क्या आप उसे देख पाए?' : 'We sent the Dealkr showcase on WhatsApp. Did you get a chance to look at it?';
  if (practice) return hi ? 'Dealkr हमारा एक live marketplace project है।' : 'Dealkr is one of our live marketplace projects.';
  return hi ? 'Dealkr हमारा एक live marketplace project है। उसका demo WhatsApp पर भेज दूँ?' : 'Dealkr is one of our live marketplace projects. Would you like the demo on WhatsApp?';
}

// Quick path for focused questions. Leave mixed requests, corrections and actions
// with the model, which can invoke the same lookup for less common wording.
export function directTopic(text: string, previous = '') {
  const q = text.trim().toLowerCase().replace(/[,，]+/g, ' ').replace(/\s+/g, ' ');
  if (!q || q.startsWith('[') || q.length > 145 || /send|भेज|bhej|book|callback|proposal|agreement|cancel|मत करो|नहीं चाहिए|नहीं लेना|(?:[?？].+\S)/.test(q)) return;
  if (/^(?:hello |हेलो |जी |अच्छा |तो |सर |बताइए |हां )*(?:आप |तुम |aap |ap )?(?:कौन|कोन|kaun|kon)(?: (?:बोल|बात|कर|रहे|रहा|रही|हैं|है|हो|से|जी|बोलते|bol|baat|kar|rahe|ho|hai|hain|sir|सर))*[?।.! ]*$|^who (?:is (?:this|speaking|calling)|are you|am i (?:talking|speaking) to)[?!. ]*$/.test(q)) return 'identity';
  if (/(?:आप|तुम|aap|are you|is this).{0,15}(?:\bai\b|ए ?आई|robot|रोबोट|\bbot\b)/.test(q) && !/app|feature|चाहिए|बना|build|integrat|automation|service/.test(q)) return 'automation';
  if (/^(?:मुझे |मैं |हम |ठीक है |बस |i will start |i’ll start |i'll start )?(?:एक महीने बाद|अगले महीने|ek mahine baad|next month|one month later)(?: लेना है| लेंगे| लूँगा| लूंगा| शुरू करेंगे| चाहिए)?[।.! ]*$/.test(q)) return 'timing';
  if (/\sऔर |\band\b|\baur\b|लेकिन|\bbut\b/.test(q)) return;
  const cost = /cost|price|fee|charge|खर्च|ख़र्च|कीमत|पैस|khar[ct]|दाम/.test(q);
  if (/दोनों plans?|दोनों प्लान|both plans|subscription.*one.?time|one.?time.*subscription/.test(q) &&
    /difference|compare|अंतर|फर्क|फ़र्क/.test(q) && !cost) return 'plans';
  if (/दुकान|shops?|vendors?|वेंडर|seller/.test(q) && /कैसे जोड़|कैसे लाऊँ|कैसे लाएं|how (?:do|can|to).*(?:onboard|recruit|sign up|bring in)/.test(q)) return 'onboarding';
  if (/orders? बढ़ा|ऑर्डर बढ़ा|increase (?:online )?orders/.test(q) && /किराने|मेरी दुकान|single shop|my shop|grocery store/.test(q)) return 'shop_growth';
  const site = /website|web site|वेबसाइट|वेब साइट|landing page/.test(q);
  if (site && /full ?mart|फुलमार्ट|package|included|शामिल|के साथ|के अंदर/.test(q)) return 'included_site';
  if (site && !/e-?commerce|ई.?कॉमर्स|shopify|multi.?page|shopping|store|booking|app|ऐप|ऑर्डर|orders?|dynamic|portal/.test(q) &&
    (cost || /प्राइस|रेट|कितने में|single.?page|सिंगल पेज|landing page/.test(q))) return 'website';
  if (/\bmaps?\b|मैप|नक्श/.test(q) || (/map|मैप/.test(previous.toLowerCase()) && /free limit|quota|लिमिट/.test(q))) {
    if (/account|अकाउंट|switch|बदल/.test(q)) return 'map_quota';
    if ((!/free|फ्री/.test(q) && (cost || /rate|रेट|प्राइस/.test(q))) || /बाद|beyond|after|overage/.test(q)) return 'map_cost';
    return 'maps';
  }
  if (/template|टेम्पलेट|टेंपलेट|टेम्प्लेट|टेंप्लेट|custom design|design process|डिज़ाइन कैसे|sketch/.test(q) && !/otp|whatsapp|ओटीपी|message|sms|template id/.test(q)) return 'design';
  if (/play ?store|प्ले ?स्टोर|google play/.test(q) && /reject|spam|ban\b|suspend|terminate|स्पैम|बैन|रिजेक्ट/.test(q)) return 'store_review';
  if (/कितने दिन|कितना (?:दिन|टाइम|समय)|kitne din|how (?:long|many days)|timeline|कब तक|कब मिलेगा|कब होगी/.test(q) &&
    /app|एप्लिकेशन|एप्लीकेशन|ऐप|एप|project|प्रोजेक्ट|बनाने|develop|delivery करेंगे|डिलीवरी करेंगे/.test(q) &&
    !/order|ऑर्डर|rider|refund|approval|approve/.test(q)) return 'delivery';
  if (/maintenance|maintain|मेंटेन|मेन्टेन|रखरखाव/.test(q)) return 'support';
  const pos = /\bpos\b|पी ?ओ ?एस|पीओएस|पॉस/.test(q);
  const vendor = /vendors?|वेंडर|वेन्डर|दुकानदार|seller/.test(q);
  if (vendor && /voice|बोल|आवाज़|आवाज|speak/.test(q)) return 'vendor_voice';
  if (pos && /restaurant|रेस्टोरेंट|medical|pharmacy|मेडिकल|फार्मेसी/.test(q) && !cost) return 'service_pos';
  if (pos && /कमा|ले सक|चार्ज कर|charge (?:a |my )?(?:shop|vendor)|moneti[sz]|income/.test(q)) return 'vendor_income';
  if (pos && /(?:vendors?|वेंडर|दुकान) से/.test(q) && /charges?|पैसे|ले सकते/.test(q)) return 'vendor_income';
  if (pos && !/restaurant|रेस्टोरेंट|medical|pharmacy|hardware cost/.test(q) && !cost) return 'pos';
  if (vendor && !/single|सिंगल|multi|मल्टी/.test(q) && /के लिए क्या|को क्या|app में|vendor app|वेंडर ऐप|seller app|what (?:do|does|will) (?:the )?vendors?/.test(q)) return 'vendor';
  if (/advertis|sponsored|brand collab|विज्ञापन|ब्रांड|एडवरटाइज/.test(q) && /कमा|कैसे|income|revenue|how|collab/.test(q)) return 'advertising';
  if (/business कैसे|बिज़?नेस कैसे|पैसे कैसे|कमाई कैसे|moneti[sz]|grow my|earn money|increase sales/.test(q)) {
    const context = q + ' ' + previous.toLowerCase();
    if (/multi.?vendor|marketplace|मल्टी|कई दुकान/.test(context)) return 'marketplace_growth';
    if (/single.?vendor|my shop|single shop|मेरी दुकान|एक दुकान|सिंगल/.test(context)) return 'shop_growth';
  }
  if (/subscription|सब्सक्रिप्शन/.test(q) && /server|सर्वर|hosting/.test(q) && cost) return 'hosting';
  const store = /play ?store|google play|प्ले ?स्टोर/.test(q);
  if (/portfolio|पोर्टफोलियो|previous project|पुराने project|पिछले project/.test(q) && !cost && /show|देख|दिख|है|example|demo|have/.test(q)) return 'portfolio';
  const otp = /\botps?\b|ओटीपी/.test(q);
  const sms = /\b(?:dlt|sms|2factor)\b|डीएलटी|एसएमएस|टू फैक्टर/.test(q);
  const whatsapp = /whatsapp|व्हाट्सऐप|व्हाट्सएप/.test(q);
  if (!/नहीं आ|not received|failed|problem|issue|गलत|invalid/.test(q)) {
    if (sms && whatsapp) return 'otp_options';
    if (sms && (otp || cost || /चार्ज|लगेगा|registration|कैसे|process|option|समझा|explain/.test(q))) return 'sms';
    if (otp && (whatsapp || /recharge|रिचार्ज/.test(q))) return 'otp';
    if (otp && (cost || /कैसे|option|तरीके|how/.test(q))) return 'otp_options';
  }
  if (store && /किस|कौन|मेरा|मेरे|आपके|अपना|खुद|ख़ुद|मेरी|whose|your|mine|my |kiska|mere|aapke|mera/.test(q) && !cost) return 'publishing';
  if (store && cost) return 'play_fee';
  if (/app ?store|apple developer|ऐप स्टोर|एप्पल/.test(q) && /account|अकाउंट|publish|upload|किस|fee|charge|cost/.test(q)) return 'apple';
  if (/third.?party|थर्ड पार्टी|थर्ड पार्‍टी/.test(q) && (cost || /extra|अलग|चार्ज/.test(q))) return 'third_party';
  if (/कितन|how (?:many|much)|kitn[aei]|capacity|limit|संख्या/.test(q)) {
    if (!cost && !/कितने दिन|how many days|delivery time|कब तक/.test(q) && /orders?|ऑर्डर|आर्डर/.test(q) && /server|सर्वर|daily|रोज|दिन|handle|capacity|per day|ले सकते/.test(q)) return 'orders';
    if (!cost && /users?|यूज़र|यूजर/.test(q) && /server|सर्वर|daily|रोज|दिन|handle/.test(q)) return 'users';
    if (/clients?|क्लाइंट|क्लाइंट्स|कंपनी|कम्पनी|company|companies|customers?|कस्टमर/.test(q) && /deliver|डिलीवर|डिलिवर|acquir|served|काम किया|बना चुके|आपके पास|do you have/.test(q)) return 'clients';
  }
  if (/server|सर्वर|hostinger|hosting|होस्टिंग|kvm/.test(q)) {
    if (cost && !/subscription|सब्सक्रिप्शन|monthly/.test(q)) return 'server_budget';
    if (/किस|कौन|कहाँ|whose|who |own|provide|kiska|kaun|रहेगा|देगा|included/.test(q)) return 'hosting';
  }
  if (cost && !/subscription|सब्सक्रिप्शन|monthly/.test(previous.toLowerCase()) && /server|सर्वर|hosting|होस्टिंग|kvm/.test(previous.toLowerCase()) && /^(?:(?:उसका|तो|फिर|और|कितना|क्या|खर्चा?|आएगा|होगा|पड़ेगा|how|much|will|does|it|cost)\s*)+[?।.!]*$/.test(q)) return 'server_budget';
}

export function confirmedDemo(message: { direction: string; state: string; providerMessageId: string | null; body: string }) {
  return message.direction === 'outbound' && !!message.providerMessageId &&
    ['sent', 'delivered', 'read'].includes(message.state) &&
    /https:\/\/(?:dealkr\.com\/home|play\.google\.com\/store\/apps\/details\?id=com\.dealkr\.app)(?:\s|$)/i.test(message.body);
}
