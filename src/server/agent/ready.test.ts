import { describe, expect, it } from 'vitest';
import { checkReply } from './guard';
import { readyReply } from './ready';

const first = (text: string) => readyReply([{ from: 'customer', text }]);

describe('ready-made answers', () => {
  it('answers small talk without AI, and leaves business messages to the AI', () => {
    for (const text of ['Hi', 'hii', 'Hello sir', 'When are you open?', 'Call me']) {
      const answer = first(text);
      expect(answer, text).not.toBeNull();
      expect(checkReply(answer!.reply), text).toBeNull();
      expect(answer!.costUsd).toBe(0);
    }
    for (const text of ['Demo', 'Price?', 'Dukan', 'What is included in ₹29,999?']) expect(first(text), text).toBeNull();
  });
  it('leaves real questions and mid-chat replies to the AI', () => {
    expect(first('mera medicine shop hai, kitna din lagega?')).toBeNull();
    expect(readyReply([{ from: 'shotlin', text: 'x' }, { from: 'customer', text: 'price' }])).toBeNull();
    expect(readyReply([{ from: 'shotlin', text: 'x' }, { from: 'customer', text: 'ok' }])).toBeNull();
  });
  it('does not repeat itself', () => {
    const answer = first('call me')!;
    expect(readyReply([{ from: 'shotlin', text: answer.reply }, { from: 'customer', text: 'call me' }])).toBeNull();
  });
});
