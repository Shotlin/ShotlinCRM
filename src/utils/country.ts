import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

export type PhoneCountry = { code: string; name: string; flag: string };

const names = typeof Intl !== 'undefined' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
const cache = new Map<string, PhoneCountry | null>();

// Regional-indicator letters make a flag emoji from a two-letter country code.
export const flagEmoji = (code: string) =>
  String.fromCodePoint(...[...code.toUpperCase()].map((letter) => 127397 + letter.charCodeAt(0)));

// The country a phone number belongs to, from its international prefix. Null when unknown.
export function phoneCountry(phone: string): PhoneCountry | null {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (cache.has(digits)) return cache.get(digits) ?? null;
  const code = parsePhoneNumberFromString(`+${digits}`)?.country;
  const result = code ? { code, name: names?.of(code) ?? code, flag: flagEmoji(code) } : null;
  cache.set(digits, result);
  return result;
}
