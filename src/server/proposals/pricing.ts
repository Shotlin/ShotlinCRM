// Shotlin's price rule (Sayan, 20 Dec 2026). The first module: single vendor ₹30,000 or multi vendor ₹50,000
// one time, ₹5,000 a month on subscription for either. Each extra module: +₹20,000 one time or +₹2,000 a month.
// Website, customer, vendor and rider apps, admin dashboard and the POS systems are included. GST 18% on top.
export const MODULES = ['grocery', 'food', 'shop', 'services', 'medical', 'rides'] as const;
export type Module = (typeof MODULES)[number];
export type VendorType = 'single' | 'multi';

export const MODULE_NAMES: Record<Module, string> = {
  grocery: 'Grocery', food: 'Food Delivery', shop: 'Shop (E-commerce)', services: 'Services', medical: 'Medical', rides: 'Bike Rides',
};

export const PRICE = {
  oneTime: { single: 30_000, multi: 50_000 },
  monthly: { single: 5_000, multi: 5_000 },
  extraOneTime: 20_000,
  extraMonthly: 2_000,
  gstPct: 18,
} as const;

export type Quote = {
  vendor: VendorType;
  modules: Module[];
  extraModules: number;
  oneTime: { base: number; extras: number; total: number; gst: number; withGst: number };
  monthly: { base: number; extras: number; total: number; gst: number; withGst: number };
};

const gst = (value: number) => Math.round((value * PRICE.gstPct) / 100);

// Keeps the order of MODULES and drops repeats; at least one module.
export function cleanModules(modules: readonly string[]): Module[] {
  const picked = MODULES.filter((module) => modules.includes(module));
  return picked.length ? picked : ['grocery'];
}

export function quote(vendor: VendorType, modules: readonly string[]): Quote {
  const list = cleanModules(modules);
  const extraModules = list.length - 1;
  const line = (base: number, each: number) => {
    const extras = extraModules * each;
    const total = base + extras;
    return { base, extras, total, gst: gst(total), withGst: total + gst(total) };
  };
  return {
    vendor, modules: list, extraModules,
    oneTime: line(PRICE.oneTime[vendor], PRICE.extraOneTime),
    monthly: line(PRICE.monthly[vendor], PRICE.extraMonthly),
  };
}

// Every amount the rule can produce, with and without GST, for the safety check on AI replies.
export function allPriceAmounts(): number[] {
  const out = new Set<number>([PRICE.extraOneTime, PRICE.extraMonthly, gst(PRICE.extraOneTime), gst(PRICE.extraMonthly)]);
  for (const vendor of ['single', 'multi'] as const) {
    for (let count = 1; count <= MODULES.length; count += 1) {
      const q = quote(vendor, MODULES.slice(0, count));
      for (const line of [q.oneTime, q.monthly]) for (const value of [line.base, line.extras, line.total, line.gst, line.withGst]) if (value) out.add(value);
    }
  }
  return [...out].sort((a, b) => a - b);
}

export const inr = (value: number) => `₹${new Intl.NumberFormat('en-IN').format(value)}`;
