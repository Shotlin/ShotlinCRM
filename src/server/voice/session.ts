import type Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { agentPriceRequests, whatsappCalls } from '../db/schema';
import { amountsIn, checkReply } from '../agent/guard';
import { cloudCallAction, cloudCallPermission, cloudStartCall } from '../integrations/whatsapp/send';
import { markCall, recordOutboundCall } from '../services/calls';
import { sendManualMessage } from '../services/messages/send';
import { takeSentences, toFrames } from './audio';
import { think } from './brain';
import { CallMedia } from './media';
import type { PhoneMedia } from './phone';
import { GreetingHold } from './bridge';
import { contextPack, findOrCreateCaller, isFounder, runTool, saveCall, type CallState, type Caller } from './memory';
import { SarvamListener, speak } from './sarvam';

export type IncomingCall = { workspaceId: string; callId: string; phone: string; name: string; leadId?: string | null; sdpOffer: string; outbound?: boolean; note?: string; line?: PhoneMedia };

const MAX_CALL_MS = Number(process.env.CALL_MAX_MINUTES ?? 15) * 60_000;
const QUIET_MS = 12_000;
const SAFE_LINE = 'Exact price मैं आपको WhatsApp पर भेज देता हूँ।';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// We called and nobody picked up: a short WhatsApp line, never to a founder.
export async function sendMissedCallNote(call: Pick<IncomingCall, 'workspaceId' | 'callId' | 'phone' | 'leadId'>) {
  if (!call.leadId || isFounder(call.phone)) return;
  await sendManualMessage({ workspaceId: call.workspaceId, leadId: call.leadId, body: 'Aapko call kiya tha, baat nahi ho payi 🙏 Jab free hon, yahin se call kijiye ya time likh dijiye.', clientIdempotencyKey: `agent:call:missed:${call.callId}` }).catch(() => undefined);
}

// One live AI call: hear, think, speak, and remember.
export class CallSession {
  private media: CallMedia | PhoneMedia;
  private listener: SarvamListener;
  private caller!: Caller;
  private context = '';
  private history: Anthropic.MessageParam[] = [];
  private pendingResults: Anthropic.ToolResultBlockParam[] = [];
  private transcript: { who: 'caller' | 'agent'; text: string }[] = [];
  private turn: AbortController | null = null;
  private queue: string[] = [];
  private busy = false;
  private ended = false;
  private hangupAfterSpeech = false;
  private lastActivity = Date.now();
  private nudged = false;
  private allowed = new Set<number>();
  private state: CallState = { heard: 0, lastSaid: '' };
  private started = Date.now();
  private watch: NodeJS.Timeout | null = null;
  // On a phone call we place, the greeting waits until the other person is there.
  private hold: GreetingHold | null = null;
  private pickedUp = false;
  done: Promise<void>;
  private finish!: () => void;

  constructor(private readonly call: IncomingCall) {
    this.done = new Promise((resolve) => { this.finish = resolve; });
    this.media = call.line ?? new CallMedia();
    this.listener = new SarvamListener({
      speechStart: () => this.interrupt(),
      final: (text) => this.heard(text),
      error: (message) => console.warn('[voice] listener', this.call.callId, message),
    });
  }

  async start() {
    this.caller = await findOrCreateCaller(this.call.workspaceId, this.call.phone, this.call.name, this.call.leadId);
    this.context = await contextPack(this.caller);
    const quotes = await db.select({ sent: agentPriceRequests.sent }).from(agentPriceRequests).where(eq(agentPriceRequests.leadId, this.caller.leadId));
    this.allowed = amountsIn(quotes.map((row) => row.sent ?? '').join(' '));
    await this.listener.open();
    this.media.onAudio = (pcm) => this.listener.write(pcm);
    this.media.onIdle = () => {
      this.lastActivity = Date.now();
      if (this.hangupAfterSpeech) void this.end('agent ended the call');
    };
    if (this.media instanceof CallMedia) {
      if (!(await this.connectWhatsApp(this.media))) return;
    } else {
      // A phone line is already connected when its audio stream starts.
      this.media.onClosed = () => void this.end(this.hold?.waiting ? 'not answered' : 'caller hung up');
      console.log('[voice] answered phone', this.call.callId, this.caller.phone);
    }
    this.watch = setInterval(() => void this.tick(), 2_000);
    this.started = Date.now();
    this.lastActivity = Date.now();
    if (this.call.line && this.call.outbound && !this.pickedUp) {
      // Our phone shows "connected" while it still rings, so say nothing until they speak.
      console.log('[voice] waiting for them to pick up', this.call.callId);
      this.hold = new GreetingHold(() => void this.end('not answered'));
      return;
    }
    this.enqueue(this.greeting());
  }

  // The phone bridge says the call was picked up.
  answered() {
    if (!this.hold) {
      // Still starting: greet straight away once ready.
      this.pickedUp = true;
      return;
    }
    if (!this.hold.release()) return;
    this.lastActivity = Date.now();
    this.enqueue(this.greeting());
  }

  private greeting() {
    return isFounder(this.caller.phone)
      ? this.call.note
        ? `[You called the founder and he just picked up. Tell him this quickly in Hindi: ${this.call.note}]`
        : '[The founder just picked up. Say a quick excited hello in under 10 words and ask what he needs.]'
      : this.call.outbound
      ? '[You called them and they just picked up. Greet them as described under Opening, say why you are calling, and ask if this is a good time.]'
      : '[The call just connected. Greet them now as described under Opening.]';
  }

  private async connectWhatsApp(media: CallMedia) {
    if (this.call.outbound) {
      if (!(await this.ring())) {
        await sendMissedCallNote({ ...this.call, phone: this.caller.phone, leadId: this.caller.leadId });
        await this.end('not answered');
        return false;
      }
    } else {
      const sdp = await media.answer(this.call.sdpOffer);
      await cloudCallAction(this.call.callId, 'pre_accept', sdp);
      await cloudCallAction(this.call.callId, 'accept', sdp);
      await markCall(this.call.workspaceId, this.call.callId, { status: 'answered', answeredAt: new Date(), seen: true, leadId: this.caller.leadId });
    }
    for (let i = 0; i < 50 && media.peer.connectionState !== 'connected'; i += 1) await wait(100);
    console.log('[voice] answered', this.call.callId, this.caller.phone, media.peer.connectionState);
    media.peer.connectionStateChange.subscribe((state) => {
      if (state === 'failed' || state === 'closed' || state === 'disconnected') void this.end(`connection ${state}`);
    });
    return true;
  }

  // We place the call: their audio answer arrives by webhook, then we wait for them to pick up.
  private async ring() {
    if (!(await cloudCallPermission(this.caller.phone))) {
      console.warn('[voice] no call permission', this.caller.phone);
      return false;
    }
    const media = this.media as CallMedia;
    const offer = await media.offer();
    this.call.callId = await cloudStartCall(this.caller.phone, offer);
    await recordOutboundCall(this.call.workspaceId, { id: this.call.callId, leadId: this.caller.leadId, phone: this.caller.phone, name: this.caller.name });
    let connected = false;
    for (let i = 0; i < 120; i += 1) {
      await wait(500);
      const [row] = await db.select({ sdp: whatsappCalls.sdpOffer, status: whatsappCalls.status, answeredAt: whatsappCalls.answeredAt, endedAt: whatsappCalls.endedAt })
        .from(whatsappCalls).where(eq(whatsappCalls.id, this.call.callId)).limit(1);
      if (!connected && row?.sdp) {
        await media.peer.setRemoteDescription({ type: 'answer', sdp: row.sdp });
        connected = true;
      }
      if (connected && row?.answeredAt) return true;
      if (row?.status === 'declined' || row?.endedAt) return false;
    }
    return false;
  }

  // Every two seconds: did they hang up, go quiet, or talk too long?
  private async tick() {
    if (this.ended || this.hold?.waiting) return;
    if (!this.call.line) {
      const [row] = await db.select({ endedAt: whatsappCalls.endedAt }).from(whatsappCalls).where(eq(whatsappCalls.id, this.call.callId)).limit(1);
      if (row?.endedAt) return this.end('caller hung up');
    }
    if (Date.now() - this.started > MAX_CALL_MS && !this.hangupAfterSpeech) {
      this.enqueue('[The call has run very long. Summarise the next step in one line, say goodbye and end the call.]');
      this.hangupAfterSpeech = true;
      return;
    }
    const quiet = !this.busy && !this.media.speaking && Date.now() - this.lastActivity > QUIET_MS;
    if (!quiet) return;
    if (!this.nudged) {
      this.nudged = true;
      this.lastActivity = Date.now();
      this.enqueue('[The caller has been silent. Gently check if they can hear you.]');
    } else {
      this.hangupAfterSpeech = true;
      this.lastActivity = Date.now();
      this.enqueue('[Still silent. Say you will send the details on WhatsApp, say goodbye and end the call.]');
    }
  }

  // The caller started talking: stop speaking at once and drop the rest of this answer.
  private interrupt() {
    this.lastActivity = Date.now();
    if (this.media.speaking || this.busy) {
      this.media.stopSpeaking();
      this.turn?.abort();
    }
  }

  private heard(text: string) {
    this.lastActivity = Date.now();
    this.nudged = false;
    this.state.heard += 1;
    this.state.lastSaid = text;
    this.transcript.push({ who: 'caller', text });
    // Their first words on a call we placed: now greet, knowing what they said.
    if (this.hold?.release()) {
      this.started = Date.now();
      return this.enqueue(`${this.greeting()} They just said: "${text}"`);
    }
    this.enqueue(text);
  }

  private enqueue(text: string) {
    this.queue.push(text);
    if (!this.busy) void this.drain();
  }

  private async drain() {
    this.busy = true;
    while (this.queue.length && !this.ended) {
      // Several pieces heard while we were thinking count as one turn.
      const text = this.queue.splice(0).join(' ');
      await this.respond(text).catch((error) => console.warn('[voice] turn failed', this.call.callId, error instanceof Error ? error.message : error));
    }
    this.busy = false;
  }

  private async respond(text: string, depth = 0): Promise<void> {
    const content: Anthropic.ContentBlockParam[] = [...this.pendingResults, ...(text ? [{ type: 'text' as const, text }] : [])];
    this.pendingResults = [];
    this.history.push({ role: 'user', content });
    const controller = new AbortController();
    this.turn = controller;
    let buffer = '';
    let said = '';
    let speech = Promise.resolve();
    const say = (sentence: string) => {
      const blocked = checkReply(sentence, this.allowed);
      const line = blocked && /price|password|payment/.test(blocked) ? SAFE_LINE : sentence;
      said += `${line} `;
      speech = speech.then(async () => {
        if (controller.signal.aborted) return;
        const pcm = await speak(line, controller.signal);
        if (!controller.signal.aborted) this.media.play(toFrames(pcm));
      }).catch((error) => {
        if (!controller.signal.aborted) console.warn('[voice] speech failed', error instanceof Error ? error.message : error);
      });
    };
    let result;
    try {
      result = await think({
        context: this.context,
        founder: isFounder(this.caller.phone),
        messages: this.history,
        signal: controller.signal,
        onText: (delta) => {
          const parts = takeSentences(buffer + delta);
          buffer = parts.rest;
          parts.sentences.forEach(say);
        },
      });
    } catch (error) {
      if (controller.signal.aborted) {
        if (said.trim()) {
          this.history.push({ role: 'assistant', content: `${said.trim()} [interrupted]` });
          this.transcript.push({ who: 'agent', text: `${said.trim()} [interrupted]` });
        }
        return;
      }
      throw error;
    }
    if (buffer.trim()) say(buffer.trim());
    await speech;
    if (said.trim()) this.transcript.push({ who: 'agent', text: said.trim() });
    this.history.push({ role: 'assistant', content: result.content });
    if (result.stopReason === 'refusal') this.history.push({ role: 'user', content: '[continue]' });
    for (const call of result.toolCalls) {
      const output = await runTool(this.caller, this.call.callId, call.name, call.input, this.state);
      if (call.name === 'end_call') this.hangupAfterSpeech = true;
      this.pendingResults.push({ type: 'tool_result', tool_use_id: call.id, content: output });
    }
    // A turn that only used a tool still owes the caller words.
    const report = result.toolCalls.some((call) => call.name.endsWith('proposal'));
    if (result.toolCalls.length && (report || !said.trim()) && depth < 2 && !this.hangupAfterSpeech) return this.respond('', depth + 1);
    if (this.hangupAfterSpeech && !this.media.speaking) void this.end('agent ended the call');
  }

  async end(reason: string) {
    if (this.ended) return;
    this.ended = true;
    if (this.watch) clearInterval(this.watch);
    this.hold?.cancel();
    this.turn?.abort();
    console.log('[voice] ending', this.call.callId, reason);
    this.listener.close();
    if (!this.call.line && reason !== 'caller hung up') await cloudCallAction(this.call.callId, 'terminate').catch(() => undefined);
    await this.media.close();
    if (this.call.line && reason === 'not answered') await sendMissedCallNote({ ...this.call, phone: this.caller.phone, leadId: this.caller.leadId });
    const seconds = Math.round((Date.now() - this.started) / 1000);
    await saveCall(this.caller, this.call.callId, this.context, this.transcript, seconds).catch((error) => console.warn('[voice] save failed', error instanceof Error ? error.message : error));
    this.finish();
  }
}
