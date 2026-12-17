import { describe, expect, it } from 'vitest';
import { sendsTo, whyQuiet, readyToTalk } from './policy';

const base = { tags: [], isLatest: true, lastHumanReplyAt: null, repliesLastHour: 0, now: new Date('2026-12-12T12:00:00Z'), pauseHours: 12 };

describe('ready to talk', () => {
  it('spots a customer who wants to start or meet', () => {
    for (const text of ['is mahine start karna hai', 'We are planning to start this month', 'meeting rakho', 'abhi call karo', 'kal 5 baje', 'Call me']) expect(readyToTalk(text), text).toBe(true);
    for (const text of ['price kya hai', 'demo bhejo', 'not interested, no call', 'ok', 'Baki ami janachhi khub joldi Kobe ki korte hobe', 'I will let you know about the meeting', 'abhi nahi, future me start karenge']) expect(readyToTalk(text), text).toBe(false);
  });
});

describe('agent policy', () => {
  it('answers a normal chat', () => expect(whyQuiet(base)).toBeNull());
  it('stays quiet when a person replied recently, is off, or is looping', () => {
    expect(whyQuiet({ ...base, lastHumanReplyAt: new Date('2026-12-12T08:00:00Z') })).toMatch(/person/);
    expect(whyQuiet({ ...base, lastHumanReplyAt: new Date('2026-12-11T08:00:00Z') })).toBeNull();
    expect(whyQuiet({ ...base, tags: ['agent-off'] })).not.toBeNull();
    expect(whyQuiet({ ...base, repliesLastHour: 8 })).not.toBeNull();
    expect(whyQuiet({ ...base, isLatest: false })).not.toBeNull();
  });
  it('ignores other businesses\' auto-replies but answers people', () => {
    expect(whyQuiet({ ...base, text: 'Thank you for contacting Turbodry! How can we help?' })).not.toBeNull();
    expect(whyQuiet({ ...base, tags: ['ai:bot'], text: 'bhai price batao' })).toBeNull();
  });
  it('sends only to test numbers in test mode', () => {
    expect(sendsTo('test', '+91 97758 45587', '919775845587')).toBe(true);
    expect(sendsTo('test', '+919000000000', '919775845587')).toBe(false);
    expect(sendsTo('shadow', '+919775845587', '919775845587')).toBe(false);
    expect(sendsTo('auto', '+919000000000', '')).toBe(true);
  });
});
