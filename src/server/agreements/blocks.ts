import { GSTIN_PATTERN } from '../services/invoicing/validate';
import type { Block } from '../services/deals/content';
import { MODULE_NAMES, PRICE, deliverables, inr, quote, type Module, type VendorType } from '../proposals/pricing';

// Shotlin's standard FullMart agreement, written from the proposal and the plan the client chose.
// Pure, so it can be tested. Rupees are written "Rs." because the PDF font has no ₹ sign.
export type Plan = 'monthly' | 'onetime';
export type AgreementSpec = {
  party?: 'individual' | 'business';
  business: string; // the client's business or legal name, as it goes on the agreement
  signatory: string; // the person who signs for the client
  address: string; // full address with city, state and PIN
  gstin: string; // empty if they have none
  vendor: VendorType;
  modules: Module[];
  custom: string[];
  plan: Plan;
};

const rs = (rupees: number) => `Rs. ${new Intl.NumberFormat('en-IN').format(rupees)}`;
let n = 0;
const b = (type: Block['type'], text: string): Block => ({ id: `a${(n += 1)}`, type, text });

const features: Record<Module, string> = {
  grocery: 'Grocery: customers browse stores and products, order, pay and track; stores manage stock, listings and orders.',
  food: 'Food delivery: customers order from restaurant menus and track delivery; restaurants accept orders and update preparation.',
  shop: 'Shop (e-commerce): products by category with variants, cart, online payment or pay on delivery, returns and reviews.',
  services: 'Services: customers book a service and time slot; providers manage bookings and availability.',
  medical: 'Medical: medicine and healthcare orders with prescription upload for the pharmacy to check before fulfilment.',
  rides: 'Bike rides: pickup and destination, fare estimate, nearby driver matching and trip tracking (autos, cabs and parcels excluded).',
};
const pos = (modules: Module[]) => [
  modules.some((m) => m === 'grocery' || m === 'shop') ? 'retail POS' : '',
  modules.includes('food') ? 'restaurant POS' : '',
  modules.includes('medical') ? 'medical POS' : '',
].filter(Boolean);

// Payment steps. They always add up to the plan price exactly.
export function milestonesFor(spec: Pick<AgreementSpec, 'plan' | 'vendor' | 'modules'>) {
  const q = quote(spec.vendor, spec.modules);
  if (spec.plan === 'monthly') {
    const fee = q.monthly.total;
    const half = Math.round(fee / 2);
    return {
      base: fee,
      steps: [
        { title: 'First month: 50% advance', trigger: 'On signing this agreement', amountRupees: half },
        { title: 'First month: balance', trigger: 'On acceptance of the testing build, before public release', amountRupees: fee - half },
      ],
    };
  }
  const total = q.oneTime.total;
  const first = Math.round(total * 0.2);
  const second = Math.round(total * 0.5);
  return {
    base: total,
    steps: [
      { title: '20% advance', trigger: 'On signing this agreement', amountRupees: first },
      { title: '50% on the testing build', trigger: 'When the testing build is delivered for review', amountRupees: second },
      { title: '30% on handover', trigger: 'On acceptance, before release and source code handover', amountRupees: total - first - second },
    ],
  };
}

export function agreementBlocks(spec: AgreementSpec): Block[] {
  n = 0;
  const q = quote(spec.vendor, spec.modules);
  const names = q.modules.map((m) => MODULE_NAMES[m]).join(', ');
  const monthly = spec.plan === 'monthly';
  const price = monthly ? q.monthly : q.oneTime;
  const tills = pos(q.modules);
  const blocks: Block[] = [
    b('h1', '1. Parties and purpose'),
    b('p', `This Agreement is between Shotlin Digital Product Studio, Sayan Mondal (Proprietor), GSTIN 19HATPM4170H1Z1, Habra, North 24 Parganas, West Bengal ("Shotlin") and ${spec.business}${spec.party === "individual" ? ", an individual" : ""}${spec.gstin ? `, GSTIN ${spec.gstin}` : ''}, ${spec.address} ("Client"), signed for the Client by ${spec.signatory}. Shotlin will set up, brand and deliver the FullMart platform described below for the Client's business, on the ${monthly ? 'monthly subscription' : 'one-time purchase'} plan.`),
    b('h1', '2. Plan and price'),
    b('table', [
      'Item | Detail',
      `Plan | ${monthly ? 'Monthly subscription' : 'One-time purchase'}`,
      `Modules | ${names}`,
      `Vendor type | ${spec.vendor === 'multi' ? 'Multi vendor (many stores or sellers)' : 'Single vendor (the Client\'s own store)'}`,
      `First module | ${rs(monthly ? q.monthly.base : q.oneTime.base)}${monthly ? ' per month' : ''}`,
      ...(q.extraModules ? [`Extra modules | ${q.extraModules} x ${rs(monthly ? PRICE.extraMonthly : PRICE.extraOneTime)} = ${rs(price.extras)}${monthly ? ' per month' : ''}`] : []),
      `Price before GST | ${rs(price.total)}${monthly ? ' per month' : ''}`,
      `GST at 18% | ${rs(price.gst)}`,
      `Total | ${rs(price.withGst)}${monthly ? ' per month' : ''}`,
    ].join('\n')),
    b('p', 'There is no setup fee. Additional modules can be added later at Rs. 20,000 one time or Rs. 1,500 per month each, plus GST, by written amendment.'),
    b('h1', '3. What the Client gets'),
    b('bullets', [
      'Customer app for Android and iPhone under the Client\'s name, logo and colours',
      'Customer website',
      ...(spec.vendor === 'multi' ? ['Vendor app for each partner store or seller, with billing and khata book'] : []),
      'Delivery app for the Client\'s delivery staff (or the Client may use a courier such as Shiprocket)',
      ...(q.modules.includes('rides') ? ['Rider app for the Rides module'] : []),
      'Admin dashboard to manage stores, products, orders, riders, offers, payments and reports',
      `POS billing at no extra cost${tills.length ? ` (${tills.join(', ')})` : ''}; printers, scanners and other hardware are bought by the Client`,
    ].join('\n')),
    b('h2', '3.1 Modules'),
    b('bullets', q.modules.map((m) => features[m]).join('\n')),
  ];
  if (spec.custom.length) {
    blocks.push(
      b('h2', '3.2 Additions the Client asked for'),
      b('bullets', spec.custom.join('\n')),
      b('p', 'Up to 3 such custom functions are included in the price at no extra charge. Their exact behaviour is confirmed in writing before they are built; anything beyond them is a change priced in writing before work starts.'),
    );
  }
  blocks.push(
    b('h1', '4. Delivery and acceptance'),
    b('numbered', [
      'Kickoff is the later of: this Agreement signed by both parties, the advance received, and the Client\'s logo, colours, product or menu data and policies received.',
      'Shotlin delivers a testing build within 20 calendar days of kickoff, and in any case within 30 calendar days, unless the Client delays inputs or approvals or asks for a change.',
      'The Client reviews the testing build and sends one consolidated list of defects within 10 working days. Shotlin fixes in-scope defects; acceptance is the Client\'s written approval or live use of the platform.',
      'Apps are published in the Client\'s own Google Play and Apple accounts, or free in Shotlin\'s Google Play account if the Client prefers. Approval by Google and Apple is outside Shotlin\'s control and is not guaranteed.',
    ].join('\n')),
    b('h1', '5. Payments'),
    b('p', monthly
      ? `The first month is paid 50% on signing and 50% on acceptance, as in the table below. The service month starts on the go-live date; each later month (${rs(price.total)} plus GST) is due within 5 days of the same date each month. If a payment is more than 7 days late after a written reminder, Shotlin may pause the apps and dashboard until it is paid; data is not deleted during a pause.`
      : `The price is paid in three steps: 20% on signing, 50% when the testing build is delivered and 30% on acceptance, as in the table below. Source code handover follows the final payment.`),
    b('h1', monthly ? '6. Hosting, support and ownership' : '6. Hosting, support and source code'),
    b('bullets', monthly ? [
      'While the subscription is active, Shotlin provides the server, hosting, monitoring, daily backups, updates and fixes for in-scope defects. Capacity target: 10,000 to 20,000 daily users for the agreed launch workload.',
      'Shotlin keeps ownership of the FullMart software. The Client gets the right to use its branded platform while the subscription is paid. No source code is delivered under this plan.',
      'The Client owns its business data (customers, orders, products). If the subscription ends, the data is kept for 3 months, a usable export is given on written request during that time, and the data is then deleted.',
      'The Client may later buy the software outright. The purchase price and any credit for fees already paid are agreed in writing at that time.',
    ].join('\n') : [
      'Shotlin hosts the platform free for 6 months from go-live, including monitoring, backups and fixes for in-scope defects. After that the Client buys its own server and Shotlin sets it up and moves the platform at no charge.',
      'After the final payment the Client receives the full source code of its apps, website and dashboard, with a perpetual licence to use, change and host it for its own business. Shotlin keeps the right to reuse its general FullMart code for other clients; the Client may not resell the FullMart code as a product.',
      'Maintenance is free for 6 months from go-live. After that, maintenance costs Rs. 599 one time for each following year and covers 3 servicings in that year.',
      'The Client owns its business data. Capacity target: 10,000 or more daily users for the agreed launch workload.',
    ].join('\n')),
    b('h1', '7. Costs paid by the Client to other providers'),
    b('bullets', [
      'Google Play registration (US$25 one time) and Apple Developer membership (US$99 a year) if the apps are published in the Client\'s own accounts',
      'OTP messages: SMS DLT registration and credits, or WhatsApp authentication messages, in the Client\'s own account',
      'Ola Maps usage beyond the provider\'s free monthly allowance, payment gateway charges, domain name and any other paid service the Client approves',
    ].join('\n')),
    b('h1', '8. Client responsibilities'),
    b('p', `The Client provides brand assets, product or service data, prices and policies on time, and holds the licences its business needs${q.modules.includes('medical') ? ' (including pharmacy licences and prescription checks for the medical module)' : ''}. The Client is responsible for its products, prices, taxes, deliveries, refunds and customer support. Shotlin provides the software and technical support.`),
    b('h1', '9. General terms'),
    b('numbered', [
      'Confidentiality and security: both parties protect each other\'s non-public information. Shotlin uses Client data only to provide the service, applies reasonable safeguards and promptly informs the Client of any material security incident.',
      'Refunds: the advance pays for design and setup and is not refundable once work starts. If Shotlin fails to deliver for reasons within its control and does not fix this within 10 working days of written notice, the undelivered part is refunded proportionately.',
      'Termination: either party may end this Agreement if the other does not cure a material breach within 10 working days of written notice. The Client pays for services used until then. Data export and confidentiality survive.',
      `Liability: to the extent the law allows, Shotlin\'s total liability is limited to the fees paid ${monthly ? 'in the 6 months before the claim' : 'under this Agreement'}. Indirect losses and lost profit are excluded. Business results and uninterrupted service are not guaranteed.`,
      'Events outside a party\'s reasonable control excuse the delay they cause, if the affected party gives prompt notice and limits the delay.',
      'Indian law governs. The parties first try to settle a dispute in writing for 15 working days; if not settled, it goes to a sole arbitrator appointed by both parties, seated in Kolkata, West Bengal, in English.',
      'This signed Agreement and later signed amendments take priority over the proposal and website terms. Each signer confirms authority to bind the party named above.',
    ].join('\n')),
  );
  return blocks;
}

// One line for the CRM and the first page.
export function agreementSummary(spec: AgreementSpec) {
  const q = quote(spec.vendor, spec.modules);
  const line = spec.plan === 'monthly' ? q.monthly : q.oneTime;
  return `FullMart ${q.modules.map((m) => MODULE_NAMES[m]).join(' + ')}, ${spec.vendor} vendor, ${spec.plan === 'monthly' ? 'monthly subscription' : 'one-time purchase'}: ${rs(line.total)}${spec.plan === 'monthly' ? ' per month' : ''} + 18% GST. ${deliverables(spec.vendor, q.modules).replace(/^c/, 'C')} included. Testing build within 20 calendar days of kickoff, at most 30.`;
}

// What is still missing before an agreement can be made. Empty means ready.
export function missingFor(spec: Partial<AgreementSpec>) {
  const missing: string[] = [];
  if (spec.plan !== 'monthly' && spec.plan !== 'onetime') missing.push('monthly or one-time plan');
  if (!spec.modules?.length) missing.push('which modules');
  if (spec.vendor !== 'single' && spec.vendor !== 'multi') missing.push('single or multi vendor');
  if (spec.party === 'individual' && spec.gstin) missing.push('confirm business or individual');
  if (!spec.business || spec.business.trim().length < 3) missing.push(spec.party === 'individual' ? 'full name for the agreement' : 'business name for the agreement');
  if (!spec.signatory || spec.signatory.trim().length < 3) missing.push('name of the person who signs');
  if (!spec.address || spec.address.trim().length < 12 || !/\b[1-9]\d{5}\b/.test(spec.address)) missing.push('full address with city, state and PIN');
  if (spec.gstin?.trim() && (!GSTIN_PATTERN.test(spec.gstin.trim().toUpperCase()) || spec.gstin.trim().toUpperCase() === '19HATPM4170H1Z1')) missing.push('valid client GSTIN');
  return missing;
}

// The WhatsApp message with the signing link. Fixed words, prices from the rule.
export function agreementMessage(spec: AgreementSpec, url: string, language: 'hinglish' | 'english' | 'bengali') {
  const q = quote(spec.vendor, spec.modules);
  const monthly = spec.plan === 'monthly';
  const line = monthly ? q.monthly : q.oneTime;
  const advance = milestonesFor(spec).steps[0].amountRupees;
  const advanceGst = Math.round(advance * 1.18);
  const names = q.modules.map((m) => MODULE_NAMES[m]).join(', ');
  if (language === 'english') {
    return `Sir, your agreement is ready 📝\n${url}\n\n• ${names} (${spec.vendor} vendor), ${monthly ? 'monthly plan' : 'one-time plan'}\n• ${inr(line.total)}${monthly ? ' per month' : ''} + 18% GST\n• First payment on signing: ${inr(advanceGst)} including GST\n\nOpen the link, read it and sign at the bottom. The payment QR and Pay button come here right after you sign. If anything needs a change, tell me here.`;
  }
  if (language === 'bengali') {
    return `স্যার, আপনার agreement ready 📝\n${url}\n\n• ${names} (${spec.vendor} vendor), ${monthly ? 'monthly plan' : 'one time plan'}\n• ${inr(line.total)}${monthly ? ' প্রতি মাসে' : ''} + 18% GST\n• Sign করার সময় প্রথম payment: ${inr(advanceGst)} (GST সহ)\n\nLink খুলে পড়ে নিচে sign করে দিন। Sign করলেই payment এর QR আর Pay button এখানে চলে আসবে। কিছু বদলাতে চাইলে এখানেই বলুন।`;
  }
  return `Sir, aapka agreement ready hai 📝\n${url}\n\n• ${names} (${spec.vendor} vendor), ${monthly ? 'monthly plan' : 'one time plan'}\n• ${inr(line.total)}${monthly ? ' per month' : ''} + 18% GST\n• Sign karte waqt pehla payment: ${inr(advanceGst)} (GST ke saath)\n\nLink kholkar padh lijiye aur neeche sign kar dijiye. Sign karte hi payment ka QR aur Pay button yahin aa jayega. Kuch badalna ho to yahin bataiye.`;
}

// After a proposal is signed: the fixed question that collects what the agreement needs.
export const DOCUMENT_OPTIONS = 'Agreement banane ke liye ye details bhej dijiye:\n• Business ka naam\n• GST certificate, ya MSME (Udyam) registration, ya koi business registration (jo bhi ho, photo ya PDF)\n• GST ya registration nahi hai to: full name aur address with PIN (ya masked Aadhaar ki dono sides)\n• Sign kaun karega, unka naam\n• Monthly plan ya one-time plan\n\nAadhaar number, OTP ya bank details mat bhejiye.';
export const AGREEMENT_DETAILS_ASK = 'Proposal accept karne ke liye dhanyavaad 🙏 ' + DOCUMENT_OPTIONS;
