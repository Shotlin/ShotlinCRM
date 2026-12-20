import { describe, expect, it } from 'vitest';
import { forSpeech, hindiNumber } from './speech-text';

describe('speech text', () => {
  it('says Indian numbers in Hindi', () => {
    expect(hindiNumber(30_000)).toBe('तीस हज़ार');
    expect(hindiNumber(150_000)).toBe('एक लाख पचास हज़ार');
    expect(hindiNumber(5_900)).toBe('पाँच हज़ार नौ सौ');
    expect(hindiNumber(1_500)).toBe('एक हज़ार पाँच सौ');
  });
  it('rewrites prices and names for the voice', () => {
    expect(forSpeech('Shotlin का FullMart ₹30,000 one time, या ₹5,000 per month plus GST.')).toBe('शॉटलिन का फुलमार्ट तीस हज़ार रुपये one time, या पाँच हज़ार रुपये per month plus जी एस टी.');
    expect(forSpeech('बाहर ₹3 lakh लगेगा')).toBe('बाहर तीन लाख रुपये लगेगा');
  });
});
