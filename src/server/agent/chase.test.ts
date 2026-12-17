import { describe, expect, it } from 'vitest';
import { lastSaid, stopChasing } from './chase';
import { checkReply } from './guard';
import { asksForShop, showcaseWithQuestion } from './showcase';

describe('stopChasing', () => {
  it('stops on real "no money, no time" lines', () => {
    for (const text of ['Please i need some time', 'Thoda time dijiye', 'Mare pass Kuch b nhiii hai zero balance sa startv krr saken hain', 'Brother i am not business owner', 'Ok wait', 'Skip', 'budget nahi hai abhi', 'abhi student hu']) {
      expect(stopChasing(text), text).toBe(true);
    }
  });
  it('keeps going with real interest', () => {
    for (const text of ['Hi', 'Grocery food delivery', 'Price kya rahega?', '1.5 month me start karna hai', 'Send demo', 'Haa tik h']) {
      expect(stopChasing(text), text).toBe(false);
    }
  });
  it('reads the last thing the customer said', () => {
    expect(lastSaid([{ from: 'customer', text: 'a' }, { from: 'shotlin', text: 'x' }, { from: 'customer', text: 'b' }, { from: 'customer', text: 'c' }, { from: 'shotlin', text: 'y' }])).toBe('b c');
  });
});

describe('Dealkr showcase', () => {
  it('matches shop and e-commerce asks', () => {
    for (const text of ['Mujhe same to same meesho haisa app banwana', 'flipkart type app', 'Dukan app chahiye', 'ecom app with local shops', 'Online smart phone, electronics Gadgets', 'mobile app']) {
      expect(asksForShop(text), text).toBe(true);
    }
    expect(asksForShop('play store account chahiye')).toBe(false);
    expect(asksForShop('salon website')).toBe(false);
  });
  it('passes the safety check in every language', () => {
    for (const language of ['hinglish', 'english', 'bengali'] as const) {
      expect(checkReply(showcaseWithQuestion(language))).toBeNull();
    }
  });
});
