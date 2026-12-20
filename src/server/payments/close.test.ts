import { describe, expect, it } from 'vitest';
import { closesDeal } from './close';

describe('closesDeal', () => {
  it('hears a clear go-ahead', () => {
    for (const text of ['deal done', 'ok start kar do', 'kaam shuru karo', 'haan confirm hai', "let's proceed", 'proposal final', 'advance bhej deta hu', 'शुरू कर दो', 'chalo start karte hain']) expect(closesDeal(text), text).toBe(true);
  });
  it('ignores questions, delays and other requests', () => {
    for (const text of ['kab start karoge?', 'soch ke confirm karta hu', 'demo start karo', 'kal start karte hain', 'price confirm hai?', 'nahi confirm nahi', 'ok', 'call start karo']) expect(closesDeal(text), text).toBe(false);
  });
});
