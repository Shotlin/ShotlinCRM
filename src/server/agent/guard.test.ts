import { describe, expect, it } from 'vitest';
import { checkReply } from './guard';

describe('checkReply', () => {
  it('lets current prices and the demo login through', () => {
    expect(checkReply('Monthly ₹5,000 (₹5,900 with GST), one time ₹50,000. 3 modules ₹1,50,000.')).toBeNull();
    expect(checkReply('Login admin@poply.local Password: Admin@123')).toBeNull();
    expect(checkReply('Sirf ₹599 maintenance.')).toBeNull();
    expect(checkReply('Single vendor ₹3,000 per month (₹3,540 with GST), one time ₹30,000 (₹35,400).')).toBeNull();
  });
  it('stops old or invented prices', () => {
    expect(checkReply('Sirf ₹29,999 me')).toMatch(/price/);
    expect(checkReply('Rs 45k final')).toMatch(/price/);
    expect(checkReply('₹1.75 lakh')).toMatch(/price/);
  });
  it('stops other passwords, payment details and refusals', () => {
    expect(checkReply('password: Poply-56bc')).toMatch(/password/);
    expect(checkReply('UPI ID: 123@bank')).toMatch(/payment/);
    expect(checkReply("I'm not able to help with that")).toMatch(/refusal/);
    expect(checkReply('GST number ta ami ekhane share korte parbo na')).toMatch(/refusal/);
    expect(checkReply('Sorry sir, we cannot share that')).toMatch(/refusal/);
    expect(checkReply('Bina login ke customer cannot see the prices')).toBeNull();
    expect(checkReply('Ji sir, main confirm karke bhejta hu. Kab se start karein?')).toBeNull();
  });
});
