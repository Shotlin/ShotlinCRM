import { MODULE_NAMES, MODULES, cleanModules, inr, quote, type Module, type VendorType } from './pricing';

// What a proposal contains. Pure, so it can be tested without a database.
export type ProposalSpec = { client: string; business: string; vendor: VendorType; modules: Module[]; custom: string[] };

const words: Record<string, Module> = {
  grocery: 'grocery', kirana: 'grocery', sabzi: 'grocery', vegetable: 'grocery', dairy: 'grocery', mart: 'grocery',
  food: 'food', restaurant: 'food', cafe: 'food', 'cloud kitchen': 'food', dhaba: 'food',
  shop: 'shop', ecommerce: 'shop', 'e-commerce': 'shop', fashion: 'shop', electronics: 'shop', mobile: 'shop',
  services: 'services', service: 'services', salon: 'services', laundry: 'services', repair: 'services',
  medical: 'medical', pharmacy: 'medical', medicine: 'medical',
  rides: 'rides', ride: 'rides', bike: 'rides', taxi: 'rides',
};

// "grocery, medical" or "Grocery + Pharmacy" -> ['grocery', 'medical']. Unknown words are dropped.
export function modulesFrom(text: string): Module[] {
  const lower = text.toLowerCase();
  const found = new Set<Module>();
  for (const [word, module] of Object.entries(words)) if (new RegExp(`\\b${word}\\b`).test(lower)) found.add(module);
  return MODULES.filter((module) => found.has(module));
}

export const customFrom = (text: string) => text.split('|').map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line.length > 3).slice(0, 8);

// The deal's reference, shown to the client above the title, and read back for the next change:
// "Grocery + Medical · Multi vendor".
export const PROPOSAL_TITLE = ' · FullMart proposal';
export const specReference = (spec: ProposalSpec) =>
  `${cleanModules(spec.modules).map((module) => MODULE_NAMES[module]).join(' + ')} · ${spec.vendor === 'single' ? 'Single' : 'Multi'} vendor`.slice(0, 120);

export function specFromDeal(reference: string, brief: string): Omit<ProposalSpec, 'client'> {
  const business = brief.match(/^Business: (.*)$/m)?.[1] ?? '';
  const custom = customFrom(brief.match(/^Custom: (.*)$/m)?.[1] ?? '');
  return { vendor: /single vendor/i.test(reference) ? 'single' : 'multi', modules: cleanModules(modulesFrom(reference)), business, custom };
}

// The WhatsApp message with the link. Fixed words, so prices are always the rule's own.
export function proposalMessage(spec: ProposalSpec, url: string, language: 'hinglish' | 'english' | 'bengali') {
  const q = quote(spec.vendor, spec.modules);
  const names = q.modules.map((module) => MODULE_NAMES[module]).join(', ');
  const extra = spec.custom.length ? spec.custom.length : 0;
  if (language === 'english') {
    return `Sir, your proposal is ready 👇\n${url}\n\n• ${names} (${spec.vendor} vendor)\n• One time ${inr(q.oneTime.total)} or ${inr(q.monthly.total)} per month (+18% GST)\n• Customer app, website, vendor app, rider app, admin dashboard and POS billing (free)${extra ? `\n• ${extra} custom feature${extra > 1 ? 's' : ''} you asked for, listed inside` : ''}\n\nOpen the link to see the full proposal. If you want anything changed, tell me here.`;
  }
  if (language === 'bengali') {
    return `স্যার, আপনার proposal ready 👇\n${url}\n\n• ${names} (${spec.vendor} vendor)\n• One time ${inr(q.oneTime.total)} বা ${inr(q.monthly.total)} প্রতি মাসে (+18% GST)\n• Customer app, website, vendor app, rider app, admin dashboard আর POS billing (ফ্রি)${extra ? `\n• আপনার চাওয়া ${extra}টা custom feature ভেতরে লেখা আছে` : ''}\n\nLink খুলে পুরো proposal দেখে নিন। কিছু বদলাতে চাইলে এখানেই বলুন।`;
  }
  return `Sir, aapka proposal ready hai 👇\n${url}\n\n• ${names} (${spec.vendor} vendor)\n• One time ${inr(q.oneTime.total)} ya ${inr(q.monthly.total)} per month (+18% GST)\n• Customer app, website, vendor app, rider app, admin dashboard aur POS billing (free)${extra ? `\n• Aapke bataye ${extra} custom feature bhi andar likhe hain` : ''}\n\nLink kholkar poora proposal dekh lijiye. Kuch badalna ho to yahin bata dijiye.`;
}
