// What Arjun says is checked as written (₹ with digits), then rewritten here just before the voice is made,
// so prices and brand names are pronounced the way an Indian customer says them.
const ones = ['', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस',
  'सैंतीस', 'अड़तीस', 'उनतालीस', 'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास', 'पचास',
  'इक्यावन', 'बावन', 'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ', 'साठ', 'इकसठ', 'बासठ', 'तिरेसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ',
  'अड़सठ', 'उनहत्तर', 'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी', 'अस्सी', 'इक्यासी', 'बयासी',
  'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी', 'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे',
  'अट्ठानवे', 'निन्यानवे'];

// 0 to 99,99,99,999 in Hindi words, the Indian way (हज़ार, लाख, करोड़).
export function hindiNumber(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return 'शून्य';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1_000);
  const hundred = Math.floor((n % 1_000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${hindiNumber(crore)} करोड़`);
  if (lakh) parts.push(`${ones[lakh]} लाख`);
  if (thousand) parts.push(`${ones[thousand]} हज़ार`);
  if (hundred) parts.push(`${ones[hundred]} सौ`);
  if (rest) parts.push(ones[rest]);
  return parts.join(' ');
}

const words: [RegExp, string][] = [
  [/\bShotlin\b/gi, 'शॉटलिन'],
  [/\bFullMart\b/gi, 'फुलमार्ट'],
  [/\bShiprocket\b/gi, 'शिपरॉकेट'],
  [/\bPetpooja\b/gi, 'पेटपूजा'],
  [/\bDealkr\b/gi, 'डीलकर'],
  [/\bPOS\b/g, 'पी ओ एस'],
  [/\bUPI\b/g, 'यू पी आई'],
  [/\bGST\b/g, 'जी एस टी'],
  [/\bGSTIN\b/g, 'जी एस टी नंबर'],
  [/\bAPK\b/g, 'ऐप'],
  [/\biPhone\b/gi, 'आईफ़ोन'],
  [/\bRapido\b/gi, 'रैपिडो'],
  [/\bZomato\b/gi, 'ज़ोमैटो'],
];

export function forSpeech(text: string): string {
  let out = text;
  // ₹30,000 / ₹1,50,000 / ₹5,000 per month / ₹3 lakh
  out = out.replace(/₹\s?(\d[\d,]*)(?:\s?(lakh|लाख))?/gi, (_, digits: string, lakh?: string) => {
    const value = Number(digits.replace(/,/g, '')) * (lakh ? 100_000 : 1);
    return `${hindiNumber(value)} रुपये`;
  });
  // Plain numbers with a comma (prices written without ₹).
  out = out.replace(/\b\d{1,2}(?:,\d{2})*,\d{3}\b/g, (match) => hindiNumber(Number(match.replace(/,/g, ''))));
  for (const [pattern, said] of words) out = out.replace(pattern, said);
  return out;
}
