// @vitest-environment node
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GreetingHold, lineFor, PhoneBridge, streamInfo, toPhone, type DialOutcome } from './bridge';

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  sent: Record<string, string>[] = [];
  send(data: string) { this.sent.push(JSON.parse(data)); }
  ping() { /* the test answers with "pong" itself */ }
  terminate() { this.readyState = 3; }
  say(message: object) { this.emit('message', Buffer.from(JSON.stringify(message))); }
  get last() { return this.sent[this.sent.length - 1]; }
}

function connected(streamWaitMs = 60_000) {
  const bridge = new PhoneBridge<{ name: string }>(streamWaitMs, 25_000);
  const socket = new FakeSocket();
  bridge.attach(socket as never);
  return { bridge, socket };
}

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'log').mockImplementation(() => undefined); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('phone numbers and streams', () => {
  it('turns any Indian number into one shape', () => {
    expect(toPhone('9775845587')).toBe('919775845587');
    expect(toPhone('09775845587')).toBe('919775845587');
    expect(toPhone('+91 97758 45587')).toBe('919775845587');
    expect(toPhone('')).toBe('');
  });

  it('reads the direction and the dial reference from the stream address', () => {
    const out = streamInfo(new URLSearchParams('direction=outbound&phone=9775845587&call=out-1&via=bridge'));
    expect(out).toEqual({ phone: '919775845587', outbound: true, ref: 'out-1', bridge: true });
    const old = streamInfo(new URLSearchParams('phone=919775845587&call=abc'));
    expect(old.outbound).toBe(false);
    expect(old.bridge).toBe(false);
  });

  it('uses the phone only when switched on and free', () => {
    expect(lineFor('bridge', true)).toBe('bridge');
    expect(lineFor('bridge', false)).toBe('whatsapp');
    expect(lineFor(undefined, true)).toBe('whatsapp');
    expect(lineFor('whatsapp', true)).toBe('whatsapp');
  });
});

describe('greeting hold', () => {
  it('releases once, and does not give up afterwards', () => {
    const giveUp = vi.fn();
    const hold = new GreetingHold(giveUp, 40_000);
    expect(hold.waiting).toBe(true);
    expect(hold.release()).toBe(true);
    expect(hold.release()).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(giveUp).not.toHaveBeenCalled();
  });

  it('gives up after 40 seconds of silence', () => {
    const giveUp = vi.fn();
    const hold = new GreetingHold(giveUp);
    vi.advanceTimersByTime(39_999);
    expect(giveUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(giveUp).toHaveBeenCalledOnce();
    expect(hold.release()).toBe(false);
  });
});

describe('phone bridge dialling', () => {
  it('cannot dial when no phone is connected', () => {
    const bridge = new PhoneBridge();
    expect(bridge.ready).toBe(false);
    expect(bridge.dial('out-1', '+919775845587', {}, { failed: vi.fn() })).toBe(false);
  });

  it('sends the dial and hands the call details to the stream once', () => {
    const { bridge, socket } = connected();
    expect(bridge.dial('out-1', '9775845587', { name: 'Asha' }, { failed: vi.fn() })).toBe(true);
    expect(socket.last).toEqual({ event: 'dial', ref: 'out-1', phone: '+919775845587' });
    expect(bridge.ready).toBe(false);
    expect(bridge.claim('other')).toBeUndefined();
    expect(bridge.claim('out-1')).toEqual({ details: { name: 'Asha' }, answered: false });
    expect(bridge.claim('out-1')).toBeUndefined();
    bridge.free('out-1');
    expect(bridge.ready).toBe(true);
  });

  it('allows one call at a time', () => {
    const { bridge } = connected();
    bridge.dial('out-1', '9775845587', { name: 'A' }, { failed: vi.fn() });
    expect(bridge.dial('out-2', '9775845588', { name: 'B' }, { failed: vi.fn() })).toBe(false);
  });

  it('reports a busy phone, a missed call, and a dial that never started', () => {
    const outcomes: DialOutcome[] = [];
    const failed = (outcome: DialOutcome) => outcomes.push(outcome);
    const { bridge, socket } = connected(30_000);
    bridge.dial('a', '9775845587', { name: '' }, { failed });
    socket.say({ event: 'busy', ref: 'a' });
    bridge.dial('b', '9775845587', { name: '' }, { failed });
    socket.say({ event: 'ringing', ref: 'b' });
    socket.say({ event: 'no_answer', ref: 'b' });
    bridge.dial('c', '9775845587', { name: '' }, { failed });
    vi.advanceTimersByTime(30_000);
    expect(socket.last).toEqual({ event: 'cancel', ref: 'c' });
    expect(outcomes).toEqual(['busy', 'no_answer', 'not_placed']);
    expect(bridge.ready).toBe(true);
  });

  it('passes on "answered", even before the stream arrives', () => {
    const answered = vi.fn();
    const { bridge, socket } = connected();
    bridge.dial('a', '9775845587', { name: '' }, { answered, failed: vi.fn() });
    socket.say({ event: 'answered', ref: 'a' });
    expect(answered).toHaveBeenCalledOnce();
    expect(bridge.claim('a')?.answered).toBe(true);
  });

  it('lets the AI take a ringing call only from a wanted number, while free', () => {
    const { bridge, socket } = connected();
    bridge.shouldTake = (phone) => phone === '919775845587';
    socket.say({ event: 'incoming', ref: 'r1', phone: '' });
    expect(socket.last).toEqual({ event: 'leave', ref: 'r1' });
    socket.say({ event: 'incoming', ref: 'r2', phone: '9999999999' });
    expect(socket.last).toEqual({ event: 'leave', ref: 'r2' });
    socket.say({ event: 'incoming', ref: 'r3', phone: '09775845587' });
    expect(socket.last).toEqual({ event: 'take', ref: 'r3' });
    expect(bridge.ready).toBe(false);
    socket.say({ event: 'incoming', ref: 'r4', phone: '9775845587' });
    expect(socket.last).toEqual({ event: 'leave', ref: 'r4' });
    socket.say({ event: 'ended', ref: 'r3' });
    expect(bridge.ready).toBe(true);
  });

  it('drops a phone that stops answering pings, and fails its dial', () => {
    const failed = vi.fn();
    const { bridge } = connected();
    bridge.dial('a', '9775845587', { name: '' }, { failed });
    vi.advanceTimersByTime(25_000);
    expect(bridge.connected).toBe(true);
    vi.advanceTimersByTime(25_000);
    expect(bridge.connected).toBe(false);
    expect(failed).toHaveBeenCalledWith('not_placed');
  });

  it('keeps a phone that answers pings', () => {
    const { bridge, socket } = connected();
    for (let i = 0; i < 4; i += 1) {
      vi.advanceTimersByTime(25_000);
      socket.emit('pong');
    }
    expect(bridge.connected).toBe(true);
  });
});
