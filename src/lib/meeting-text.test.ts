import { describe, expect, it } from 'vitest';
import { firstName, meetingLink, meetingMessage } from './meeting-text';

const at = '2026-12-12T21:30:00+05:30';

describe('meeting message', () => {
  it('never greets an emoji or a dot', () => {
    expect(firstName('🇮🇳')).toBe('');
    expect(firstName('.')).toBe('');
    expect(firstName('Ads Lead')).toBe('');
    expect(firstName('Hitesh Rajpurohit')).toBe('Hitesh');
    expect(meetingMessage({ name: '🇮🇳', phone: '+919660142697', at })).toContain('Hello Sir');
  });
  it('writes Hinglish to India and English elsewhere', () => {
    expect(meetingMessage({ name: 'Hitesh', phone: '+919109242697', at, founder: 'Sayan Mondal' })).toContain('main Sayan, Shotlin se');
    expect(meetingMessage({ name: 'Raj', phone: '+19165874917', at })).toContain('This is my personal number');
  });
  it('builds a link that keeps the whole text', () => {
    const link = meetingLink({ name: 'Hitesh', phone: '+91 91092 42697', at });
    expect(link.startsWith('https://wa.me/919109242697?text=')).toBe(true);
    expect(decodeURIComponent(link.split('text=')[1])).toContain('https://shotlin.in');
  });
});
