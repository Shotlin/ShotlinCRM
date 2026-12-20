// Sayan's own phone as a phone line. A small program on his Mac (tools/phone-bridge) drives an Android
// phone over USB and keeps a control socket open to us. We ask it to dial; it tells us what the phone does.
// Its call audio arrives on /vobiz/stream, the same way Vobiz sends it.
//
// Control messages (JSON):
//   we send   {event:"dial", ref, phone}          call this number
//             {event:"cancel", ref}               stop that dial (hang up)
//             {event:"take"|"leave", ref}         answer or ignore a call that is ringing
//   it sends  {event:"hello"}                     connected
//             {event:"incoming", ref, phone}      the phone is ringing (phone may be empty)
//             {event:"ringing"|"answered"|"no_answer"|"ended", ref}
//             {event:"busy", ref}                 the phone is already on a call, nothing was dialed
// Pure parts only here (no database), so they can be tested.
import type { WebSocket } from 'ws';

const digits = (value: string) => value.replace(/\D/g, '');

// One shape for Indian numbers, whatever the phone shows: 9775845587, 09775845587, +91 97758 45587.
export function toPhone(value: string) {
  let number = digits(value);
  if (number.length === 11 && number.startsWith('0')) number = number.slice(1);
  if (number.length === 10) number = `91${number}`;
  return number;
}

export type StreamInfo = { phone: string; outbound: boolean; ref: string; bridge: boolean };

// Who is on this audio stream and which way the call went.
export function streamInfo(params: URLSearchParams): StreamInfo {
  return {
    phone: toPhone(params.get('phone') ?? ''),
    outbound: (params.get('direction') ?? '').toLowerCase() === 'outbound',
    ref: (params.get('call') ?? '').slice(0, 80),
    bridge: params.get('via') === 'bridge',
  };
}

// Calls we place go through Sayan's phone only when that is switched on and the phone is free.
export const lineFor = (setting: string | undefined, bridgeReady: boolean): 'bridge' | 'whatsapp' =>
  setting === 'bridge' && bridgeReady ? 'bridge' : 'whatsapp';

// On a call we place from the phone, the line opens while it is still ringing. Wait for the other
// person (their first words, or the phone saying it was answered) before greeting; give up after 40 s.
export class GreetingHold {
  private timer: NodeJS.Timeout | null;
  waiting = true;

  constructor(onGiveUp: () => void, ms = 40_000) {
    this.timer = setTimeout(() => {
      if (!this.waiting) return;
      this.waiting = false;
      onGiveUp();
    }, ms);
  }

  // True only the first time, so the greeting is said once.
  release() {
    if (!this.waiting) return false;
    this.waiting = false;
    this.cancel();
    return true;
  }

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

// not_placed: the phone never said it was ringing, so nobody was called. no_stream: it rang, but no audio came.
export type DialOutcome = 'busy' | 'no_answer' | 'ended' | 'no_stream' | 'not_placed';
type Pending<T> = { ref: string; details: T; rang: boolean; answered: boolean; claimed: boolean; timer: NodeJS.Timeout; hooks: DialHooks };
type DialHooks = { answered?: () => void; failed: (outcome: DialOutcome) => void };
type Socket = Pick<WebSocket, 'send' | 'readyState' | 'OPEN' | 'on' | 'ping' | 'terminate'>;

// The one control socket from the Mac, and the one call it may carry at a time.
export class PhoneBridge<T> {
  private socket: Socket | null = null;
  private alive = false;
  private pong = true;
  private pinger: NodeJS.Timeout | null = null;
  private pending: Pending<T> | null = null;
  private inCall: string | null = null;
  private inCallSince = 0;
  // Decides whether the AI should answer a ringing call from this number.
  shouldTake: (phone: string) => boolean = () => false;

  constructor(private readonly streamWaitMs = 60_000, private readonly pingMs = 25_000) {}

  get connected() {
    return this.alive;
  }

  get ready() {
    return this.alive && !this.pending && !this.busyWithCall();
  }

  // A call never runs past 15 minutes, so an older mark is left over from a lost message.
  private busyWithCall() {
    if (this.inCall && Date.now() - this.inCallSince > 20 * 60_000) this.inCall = null;
    return Boolean(this.inCall);
  }

  private markInCall(ref: string) {
    this.inCall = ref;
    this.inCallSince = Date.now();
  }

  attach(socket: Socket) {
    this.drop();
    this.socket = socket;
    this.alive = true;
    this.pong = true;
    socket.on('pong', () => { this.pong = true; });
    socket.on('message', (raw) => this.read(String(raw)));
    socket.on('close', () => { if (this.socket === socket) this.drop(); });
    socket.on('error', () => { if (this.socket === socket) this.drop(); });
    // The web server closes a quiet socket after a minute, and a dead Mac must not look connected.
    this.pinger = setInterval(() => {
      if (!this.pong) return this.drop();
      this.pong = false;
      try { socket.ping(); } catch { this.drop(); }
    }, this.pingMs);
    console.log('[bridge] phone bridge connected');
  }

  private drop() {
    if (this.pinger) clearInterval(this.pinger);
    this.pinger = null;
    const socket = this.socket;
    const wasAlive = this.alive;
    this.socket = null;
    this.alive = false;
    try { socket?.terminate(); } catch { /* already gone */ }
    if (this.pending && !this.pending.claimed) this.fail('no_stream');
    if (wasAlive) console.log('[bridge] phone bridge disconnected');
  }

  private send(message: object) {
    if (this.socket && this.socket.readyState === this.socket.OPEN) this.socket.send(JSON.stringify(message));
  }

  // Ask the phone to call. False when it cannot (not connected, or already busy).
  dial(ref: string, phone: string, details: T, hooks: DialHooks) {
    if (!this.ready) return false;
    const timer = setTimeout(() => {
      if (this.pending?.ref !== ref || this.pending.claimed) return;
      this.send({ event: 'cancel', ref });
      this.fail('no_stream');
    }, this.streamWaitMs);
    this.pending = { ref, details, rang: false, answered: false, claimed: false, timer, hooks };
    this.send({ event: 'dial', ref, phone: `+${toPhone(phone)}` });
    return true;
  }

  // The audio stream for a dial arrived. Returns that call's details once.
  claim(ref: string) {
    const pending = this.pending;
    if (!pending || pending.ref !== ref || pending.claimed) return undefined;
    pending.claimed = true;
    clearTimeout(pending.timer);
    this.markInCall(ref);
    return { details: pending.details, answered: pending.answered };
  }

  // A call on the phone is over (session done, or the phone hung up).
  free(ref: string) {
    if (this.pending?.ref === ref) {
      clearTimeout(this.pending.timer);
      this.pending = null;
    }
    if (this.inCall === ref) this.inCall = null;
  }

  private fail(outcome: DialOutcome) {
    const pending = this.pending;
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending = null;
    pending.hooks.failed(outcome === 'no_stream' && !pending.rang ? 'not_placed' : outcome);
  }

  private read(raw: string) {
    let message: { event?: string; ref?: string; phone?: string };
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    const ref = String(message.ref ?? '').slice(0, 80);
    switch (message.event) {
      case 'incoming': {
        const phone = toPhone(String(message.phone ?? ''));
        // A hidden number, or a call while we are busy, is left for Sayan.
        const take = Boolean(ref) && phone.length >= 12 && !this.pending && !this.busyWithCall() && this.shouldTake(phone);
        if (take) this.markInCall(ref);
        this.send({ event: take ? 'take' : 'leave', ref });
        console.log('[bridge] incoming call', take ? 'taken by the AI' : 'left for Sayan');
        return;
      }
      case 'ringing':
        if (this.pending?.ref === ref) this.pending.rang = true;
        return;
      case 'answered':
        if (this.pending?.ref !== ref) return;
        this.pending.rang = true;
        this.pending.answered = true;
        this.pending.hooks.answered?.();
        return;
      case 'busy':
      case 'no_answer':
      case 'ended':
        if (this.pending?.ref === ref && !this.pending.claimed) return this.fail(message.event);
        if (message.event === 'ended') this.free(ref);
        return;
      default:
    }
  }
}
