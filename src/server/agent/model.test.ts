import { describe, expect, it } from 'vitest';
import { pickModel } from './model';

const pick = (text: string) => pickModel([{ from: 'customer', text }], 'auto');

describe('model choice', () => {
  it('uses Haiku for everyday messages', () => {
    for (const text of ['price?', 'demo bhejo', 'meri kirana dukan hai', 'Surat', 'ok', 'Hi Shotlin, I saw your video. I need a multi grocery dukaan application. Please share details.']) {
      expect(pick(text), text).toBe('haiku');
    }
  });
  it('uses Sonnet for objections, doubts and big questions', () => {
    for (const text of ['mehenga lag raha hai', 'kuch discount do', 'zomato bahut commission leta hai', 'আমার বাজেট কম, দাম বেশি', 'delivery kaise hogi? rider ka paisa kaise?', 'source code milega kya', 'do you guys also can make a WhatsApp chatbot', 'website bhi bana sakte ho?', 'what functionality does it have']) {
      expect(pick(text), text).toBe('sonnet');
    }
  });
  it('looks only at what is still unanswered, and obeys a fixed setting', () => {
    expect(pickModel([{ from: 'customer', text: 'discount?' }, { from: 'shotlin', text: 'x' }, { from: 'customer', text: 'ok' }], 'auto')).toBe('haiku');
    expect(pickModel([{ from: 'customer', text: 'discount?' }], 'haiku')).toBe('haiku');
  });
});
