import { describe, expect, it } from 'vitest';
import { checkReply } from './guard';
import { welcomeFor } from './welcome';

const first = (text: string) => welcomeFor([{ from: 'customer', text }]);

describe('new client welcome', () => {
  it('sends the two messages with prices and links, in their language', () => {
    for (const text of ['Hi', 'mera restaurant hai', 'Hi Shotlin, I saw your video. I need a multi grocery dukaan application.', 'আমার দোকান আছে', 'Call me']) {
      const answer = first(text)!;
      expect(answer.reply, text).toContain('https://shotlin.in/fullmart');
      expect(answer.reply, text).toContain('FullMart-demo.apk');
      expect(answer.followUp, text).toContain(text === 'mera restaurant hai' ? 'ApnaDhaba-restaurant.apk' : 'dealkr.com/home');
      expect(checkReply(answer.reply), text).toBeNull();
      expect(checkReply(answer.followUp!), text).toBeNull();
      expect(answer.costUsd).toBe(0);
    }
  });
  it('does not offer a call or alert the team on the first message', () => {
    const answer = first('Call me')!;
    expect(answer.handover).toBe(false);
    expect(answer.ready).toBeFalsy();
    expect(answer.followUp).not.toMatch(/call/i);
  });
  it('is only for a first message from a possible buyer', () => {
    expect(welcomeFor([{ from: 'shotlin', text: 'x' }, { from: 'customer', text: 'price' }])).toBeNull();
    expect(first('I am looking for a job')).toBeNull();
    expect(first('I need fresh organization account')).toBeNull();
  });
});
