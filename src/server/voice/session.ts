import {canCall} from '../agent/sales-store';
import { checkDestination } from '../agent/restrictions';
import { track } from '../costing/meter';
import type Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { agentPriceRequests, whatsappCalls } from '../db/schema';
import { amountsIn, checkReply } from '../agent/guard';
import { cloudCallAction, cloudCallPermission, cloudStartCall } from '../integrations/whatsapp/send';
import { markCall, recordOutboundCall } from '../services/calls';
import { sendManualMessage } from '../services/messages/send';
import { downsample48to16, takeSentences } from './audio';
import { CallRecorder, sendRecording } from './recorder';
import { think } from './brain';
import { CallMedia } from './media';
import type { PhoneMedia } from './phone';
import { GreetingHold } from './bridge';
import { contextPack, findOrCreateCaller, founderCaller, isFounder, runTool, saveCall, type CallState, type Caller } from './memory';
import { acknowledgement, discardReason, EchoFilter, prematureProposal, unfinished } from './listening';
import { notice } from './voice-cache';
import { VoiceUsage } from './usage';
import { DocumentFlow, deferredAgreement, deferredProposal, noAddress } from './documents';
import { Playback } from './playback';
import { SarvamListener } from './sarvam';
import { getPublisher } from '../realtime';
import { VOICE_CHANNEL } from './channel';
import { randomUUID } from 'node:crypto';

export type IncomingCall = { workspaceId: string; callId: string; phone: string; name: string; leadId?: string | null; sdpOffer: string; outbound?: boolean; note?: string; line?: PhoneMedia; retried?: boolean; asClient?: boolean; qualityTest?: boolean };

const MAX_CALL_MS = Number(process.env.CALL_MAX_MINUTES ?? 15) * 60_000;
const QUIET_MS = 30_000;
const SAFE_LINE = 'इस detail की पहले पुष्टि करनी होगी।';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const median = (values: number[]) => (values.length ? values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)] : null);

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
  private listeningUntil = 0;
  private continuation: NodeJS.Timeout | null = null;
  private pendingText = '';
  private overlap = false;
  private playback: { audio: Playback; message?: Anthropic.MessageParam }[] = [];
  private lastPlayed = 0;
  private echo = new EchoFilter();
  private recent = '';
  private lastVoiceAt = 0;
  // Call quality, logged at the end: gaps in their audio, our late frames, and how fast we answer.
  private stats = { inFrames: 0, inGaps: 0, maxGapMs: 0, lastIn: 0, outLate: 0, replies: [] as number[], brain: [] as number[], brainTotal: [] as number[], interrupts: 0, ignored: 0, rejectedAudio: 0, echoFrames: 0, echoes: 0, partials: 0, finalMs: [] as number[], responseMs: [] as number[] };
  private heardAt = 0;
  private bargeTimer: NodeJS.Timeout | null = null;
  private recorder = new CallRecorder();
  private documents = new DocumentFlow();
  private usage = new VoiceUsage();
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
      speechStart: () => {
        this.overlap = this.media.speaking;
        this.listeningUntil = Date.now() + 1800;
      },
      partial: (text, ms) => this.partial(text, ms),
      discarded: () => { this.stats.rejectedAudio++; this.resume(); },
      final: (text, at) => this.heard(text, at),
      error: (message) => console.warn('[voice] listener', this.call.callId, message),
    }, this.usage);
  }

  async start() {
    checkDestination(this.call.phone);
    if (this.call.outbound && !this.call.qualityTest && this.call.leadId && !isFounder(this.call.phone) && !(await canCall(this.call.workspaceId,this.call.leadId,true))) return;
    this.caller = { ...(await findOrCreateCaller(this.call.workspaceId, this.call.phone, this.call.name, this.call.leadId)), asClient: Boolean(this.call.asClient) };
    if (this.call.outbound && !this.call.qualityTest && this.caller.tags.some((tag) => tag === 'opted-out' || tag === 'agent-off')) {
      await this.end('contact opted out');
      return;
    }
    this.context = await contextPack(this.caller);
    if (this.call.qualityTest) {
      this.context += '\nThis is a live voice quality test. Greet briefly as Arjun and ask one natural question about their shop. Skip the recording notice because recording is off. Speak naturally in Hindi or English. No sales actions are available. Never claim a send or booking.';
    }
    // A call a founder asked for: what he wants from it.
    if (this.call.note?.trim() && !founderCaller(this.caller)) this.context += `\n\nWhy you are calling: your founder asked for this: "${this.call.note.trim().slice(0, 500)}". Do it on this call: understand their business and requirement (modules, single or multi vendor, city, when to start), and when you know enough, offer the proposal.`;
    const quotes = await db.select({ sent: agentPriceRequests.sent }).from(agentPriceRequests).where(eq(agentPriceRequests.leadId, this.caller.leadId));
    this.allowed = amountsIn(quotes.map((row) => row.sent ?? '').join(' '));
    await this.listener.open();
    this.media.onAudio = (pcm) => {
      const now = Date.now();
      if (this.stats.lastIn) {
        const gap = now - this.stats.lastIn;
        if (gap > 100) this.stats.inGaps += 1;
        if (gap > this.stats.maxGapMs) this.stats.maxGapMs = gap;
      }
      this.stats.lastIn = now;
      this.stats.inFrames += 1;
      if (this.echo.matches(pcm)) {
        this.stats.echoFrames++;
        this.listener.write(new Int16Array(pcm.length));
      } else this.listener.write(pcm);
      this.recorder.heard(pcm);
    };
    if (this.media instanceof CallMedia) {
      let lastOut = 0;
      this.media.onPlayed = (frame) => {
        const now = Date.now();
        if (lastOut && now - lastOut > 35 && now - lastOut < 1000) this.stats.outLate += 1;
        lastOut = now;
        this.lastPlayed = now;
        if (this.heardAt && frame.some((sample) => Math.abs(sample) > 100)) {
          this.stats.replies.push(now - this.heardAt);
          this.stats.responseMs.push(now - this.lastVoiceAt);
          this.heardAt = 0;
        }
        const reference = downsample48to16(frame);
        this.echo.played(reference);
        this.recorder.spoke(reference);
      };
    }
    this.media.onIdle = () => {
      this.lastActivity = Date.now();
      if (this.hangupAfterSpeech && !this.busy) void this.end('agent ended the call');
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
    if (!this.call.qualityTest) this.recorder.begin();
    this.lastActivity = Date.now();
    if (this.call.line && this.call.outbound && !this.pickedUp) {
      // Our phone shows "connected" while it still rings, so say nothing until they speak.
      console.log('[voice] waiting for them to pick up', this.call.callId);
      this.hold = new GreetingHold(() => void this.end('not answered'));
      return;
    }
    // The first words of a WhatsApp call are often lost while the audio path is still settling: wait a moment.
    if (this.media instanceof CallMedia) await wait(Number(process.env.CALL_GREET_DELAY_MS ?? 900));
    while (!this.ended && !this.state.heard && Date.now() < this.listeningUntil) await wait(100);
    if (!this.ended && !this.state.heard && !this.pendingText) this.enqueue(this.greeting());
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
    if (this.call.qualityTest) return '[Say नमस्ते, मैं Shotlin का कॉलिंग मेंबर अर्जुन बोल रहा हूँ। Ask about their shop. This test is unrecorded.]';
    return founderCaller(this.caller)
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
        if (this.call.qualityTest) { await this.end('not answered'); return false; }
        // A customer who did not pick up gets one more try after 3 minutes; then the missed-call line.
        if (!this.call.retried && this.caller.leadId && !founderCaller(this.caller)) {
          await sendManualMessage({ workspaceId: this.call.workspaceId, leadId: this.caller.leadId, body: 'Sir, aapko call kiya tha, shayad aap busy the 🙏 3 minute mein dobara call karta hoon.', clientIdempotencyKey: `agent:call:retry:${this.call.callId}` }).catch(() => undefined);
          const again = { ...this.call, line: undefined, callId: `out-${randomUUID()}`, retried: true };
          setTimeout(() => void getPublisher().publish(VOICE_CHANNEL, JSON.stringify(again)).catch(() => undefined), 3 * 60_000);
        } else await sendMissedCallNote({ ...this.call, phone: this.caller.phone, leadId: this.caller.leadId });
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
    if (Date.now() - this.started > MAX_CALL_MS + 15_000) return this.end('time limit');
    if (Date.now() - this.started > MAX_CALL_MS && !this.hangupAfterSpeech) {
      this.enqueue('[The call has run very long. Summarise the next step in one line, say goodbye and end the call.]');
      this.hangupAfterSpeech = true;
      return;
    }
    // Silence is not a user turn. Never infer an action or run the model on it.
    if (!this.busy && !this.media.speaking && !this.pendingText && Date.now() >= this.listeningUntil &&
      Date.now() - this.lastActivity > QUIET_MS) await this.end('silent line');
  }

  private echoContext() {
    if (!this.media.speaking && Date.now() - this.lastPlayed > 1400) return '';
    return [this.recent, ...this.playback.map(({ audio }) => audio.text)].join(' ');
  }

  private partial(text: string, ms: number) {
    if (this.ended) return;
    this.stats.partials++;
    if (ms < 100) return;
    this.listeningUntil = Date.now() + 1600;
    if (ms < Number(process.env.CALL_BARGE_MS ?? 220) || !(this.media instanceof CallMedia) ||
      !(this.media.speaking || this.busy) || discardReason(text, true, this.echoContext())) return;
    // A tentative recognition can pause playback, never write history or run tools.
    this.media.pause(true);
    if (this.bargeTimer) clearTimeout(this.bargeTimer);
    this.bargeTimer = setTimeout(() => this.resume(), 1600);
  }

  private resume() {
    this.listeningUntil = 0;
    this.overlap = false;
    if (this.bargeTimer) clearTimeout(this.bargeTimer);
    this.bargeTimer = null;
    if (this.media instanceof CallMedia) this.media.pause(false);
  }

  private recordPlayback() {
    const spoken: string[] = [];
    for (const { audio, message } of this.playback) {
      const line = audio.spoken;
      if (line) spoken.push(line);
      if (!message && line) this.history.push({ role: 'assistant', content: line });
      if (message && Array.isArray(message.content)) {
        const tools = message.content.filter((b) => b.type !== 'text');
        message.content = line || !tools.length ? [{ type: 'text', text: line || '[interrupted]' }, ...tools] : tools;
      }
    }
    if (spoken.length) this.transcript.push({ who: 'agent', text: spoken.join(' ') });
    this.recent = spoken.join(' ');
    this.playback = [];
  }

  private heard(text: string, at: number) {
    if (this.ended) return;
    const overlapping = this.overlap || this.media.speaking;
    const reason = discardReason(text, overlapping, this.echoContext());
    const answer = this.playback.map(({ audio }) => audio.text).filter(Boolean).join(' ');
    this.resume();
    if (reason || (acknowledgement(text) && !/[?？]/.test(answer))) {
      this.stats.ignored++;
      if (reason === 'echo') this.stats.echoes++;
      return;
    }
    this.lastActivity = Date.now();
    this.lastVoiceAt = at;
    this.stats.finalMs.push(this.lastActivity - at);
    this.heardAt = this.lastActivity;
    this.state.readback = !overlapping && this.playback.every(({ audio }) => !audio.text || audio.complete) ? answer : '';
    if (this.busy || this.media.speaking) {
      this.stats.interrupts++;
      this.turn?.abort();
      this.media.stopSpeaking();
      this.hangupAfterSpeech = false;
    }
    this.recordPlayback();
    this.pendingText = [this.pendingText, text].filter(Boolean).join(' ');
    if (this.continuation) clearTimeout(this.continuation);
    if (unfinished(text)) this.continuation = setTimeout(() => this.commit(), 480);
    else this.commit();
  }

  private commit() {
    if (this.ended || !this.pendingText) return;
    if (this.listeningUntil > Date.now()) {
      this.continuation = setTimeout(() => this.commit(), 100);
      return;
    }
    const text = this.pendingText;
    this.pendingText = '';
    this.continuation = null;
    this.state.heard++;
    this.state.lastSaid = text;
    if (!founderCaller(this.caller)) {
      this.documents.hear(text, this.recent);
      this.state.holdAgreement = this.documents.deferred || this.documents.kind === 'proposal';
    }
    this.transcript.push({ who: 'caller', text });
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
    const proposalSent = this.pendingResults.some((r) => typeof r.content === 'string' && r.content.startsWith('✅ Proposal sent to '));
    const content: Anthropic.ContentBlockParam[] = [...this.pendingResults, ...(text ? [{ type: 'text' as const, text }] : [])];
    this.pendingResults = [];
    this.history.push({ role: 'user', content });
    const controller = new AbortController();
    this.turn = controller;
    let buffer = '';
    let suppressed = false;
    let blockedAddress = false;
    const audio = new Playback(controller.signal, (frames, sent) => {
      if (controller.signal.aborted || this.ended) return;
      if (this.media instanceof CallMedia) this.media.play(frames, sent);
      else {
        this.media.play(frames);
        frames.forEach(sent);
      }
    }, this.usage);
    const entry: (typeof this.playback)[number] = { audio };
    this.playback.push(entry);
    const say = (raw: string) => {
      // Stage directions like "(हँसते हुए)" or "[pause]" must never be read out.
      const sentence = raw.replace(/\([^)]*\)|\[[^\]]*\]|\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim();
      if (!sentence) return;
      if (!founderCaller(this.caller) && this.documents.block(sentence)) {
        this.usage.blockedAddressRequests++;
        blockedAddress = true;
        return;
      }
      // Do not voice a premature promise while a tool is still being generated.
      if (!proposalSent && prematureProposal(sentence)) { suppressed = true; return; }
      const blocked = checkReply(sentence, this.allowed);
      const line = blocked && /price|password|payment/.test(blocked) ? SAFE_LINE : sentence;
      if (!controller.signal.aborted) audio.add(line);
    };
    // A caller may start talking before the scheduled opening.
    if (this.history.length === 1 && !this.call.qualityTest && !founderCaller(this.caller) && !text.startsWith('[')) {
      audio.add(notice);
    }
    const t0 = Date.now();
    let gotFirst = false;
    let result;
    try {
      result = await think({
        context: founderCaller(this.caller) ? this.context : this.context + '\n' + this.documents.instructions,
        founder: founderCaller(this.caller),
        qualityTest: this.call.qualityTest,
        demoSent: this.caller.demoSent,
        usage: this.usage,
        workspaceId: this.call.workspaceId,
        messages: this.history,
        signal: controller.signal,
        onText: (delta) => {
          if (!gotFirst) { gotFirst = true; this.stats.brain.push(Date.now() - t0); }
          const parts = takeSentences(buffer + delta);
          buffer = parts.rest;
          parts.sentences.forEach(say);
        },
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      void track(this.call.workspaceId, 'issue', { code: 'Voice response failed' });
      controller.abort();
      throw error;
    }
    this.stats.brainTotal.push(Date.now() - t0);
    if (buffer.trim()) say(buffer.trim());
    if (!audio.text && blockedAddress && !result.toolCalls.length) {
      const reply = this.documents.kind === 'agreement' ? deferredAgreement : this.documents.deferred ? deferredProposal : noAddress;
      if (this.recent !== reply) audio.add(reply);
      else if (this.documents.kind === 'proposal') audio.add('Proposal के लिए आपकी बताई जानकारी ही रखेंगे।');
      else audio.add('ठीक है, जब आप तैयार हों तो बताइएगा।');
    }
    if (!audio.text && suppressed && !result.toolCalls.length) say('आप किस बात की जानकारी चाहेंगे?');
    await audio.finish();
    if (controller.signal.aborted || this.ended) return;
    entry.message = { role: 'assistant', content: result.content };
    this.history.push(entry.message);
    if (result.stopReason === 'refusal') this.history.push({ role: 'user', content: '[continue]' });
    for (const call of result.toolCalls) {
      const cancelled = controller.signal.aborted || this.ended || !!this.bargeTimer || (text.startsWith('[') && call.name !== 'end_call');
      const output = this.call.qualityTest && call.name !== 'end_call' && call.name !== 'lookup_call_facts' ? 'Test only. Nothing performed.' : cancelled ? 'Interrupted. Action skipped.' :
        await runTool(this.caller, this.call.callId, call.name, call.input, this.state);
      if (!cancelled && !controller.signal.aborted && call.name === 'end_call') this.hangupAfterSpeech = true;
      this.pendingResults.push({ type: 'tool_result', tool_use_id: call.id, content: output });
    }
    if (controller.signal.aborted || this.ended) return;
    // A turn that only used a tool still owes the caller words.
    const report = result.toolCalls.some((call) => call.name !== 'end_call');
    if (report && depth < 2 && !this.hangupAfterSpeech && !this.bargeTimer) return this.respond('', depth + 1);
    if (this.hangupAfterSpeech && !this.media.speaking) void this.end('agent ended the call');
  }

  async end(reason: string) {
    if (this.ended) return;
    this.ended = true;
    if (this.watch) clearInterval(this.watch);
    this.hold?.cancel();
    if (this.continuation) clearTimeout(this.continuation);
    this.recordPlayback();
    if (this.pendingText) this.transcript.push({ who: 'caller', text: this.pendingText });
    this.turn?.abort();
    if (reason === 'start failed') void track(this.call.workspaceId, 'issue', { code: 'Call setup failed' });
    console.log('[voice] ending', this.call.callId, reason);
    if (this.bargeTimer) clearTimeout(this.bargeTimer);
    const replies = this.stats.replies.slice().sort((a, b) => a - b);
    const quality = { inFrames: this.stats.inFrames, inGapsOver100ms: this.stats.inGaps, maxInGapMs: this.stats.maxGapMs, outLateFrames: this.stats.outLate, interrupts: this.stats.interrupts, ignored: this.stats.ignored, rejectedAudio: this.stats.rejectedAudio,
      echoFrames: this.stats.echoFrames, echoes: this.stats.echoes, partials: this.stats.partials, voiceToFinalMsMedian: median(this.stats.finalMs),
      voiceToAudioMsMedian: median(this.stats.responseMs), finalToAudioMsMedian: replies[Math.floor(replies.length / 2)] ?? null, finalToAudioMsMax: replies.at(-1) ?? null, brainFirstWordMsMedian: median(this.stats.brain), brainTotalMsMedian: median(this.stats.brainTotal), turns: replies.length };
    console.log('[voice] quality', this.call.callId, JSON.stringify(quality));
    let metered: Promise<void> | undefined;
    if (this.stats.inFrames) {
      const route = this.call.line ? 'other' : !this.call.outbound ? 'inbound' :
        /^91\d{10}$/.test(this.call.phone.replace(/\D/g, '')) ? 'india-outbound' : 'other';
      const usage = this.usage.estimate((Date.now() - this.started) / 1000, route);
      console.log('[voice] usage', this.call.callId, JSON.stringify(usage));
      metered = track(this.call.workspaceId, 'voice', { ...usage, ...quality }, this.call.callId, new Date(this.started));
    }
    this.listener.close();
    if (!this.call.line && reason !== 'caller hung up') await cloudCallAction(this.call.callId, 'terminate').catch(() => undefined);
    await this.media.close();
    await metered;
    if (this.call.qualityTest) { this.finish(); return; }
    if (this.call.line && reason === 'not answered') await sendMissedCallNote({ ...this.call, phone: this.caller.phone, leadId: this.caller.leadId });
    const seconds = Math.round((Date.now() - this.started) / 1000);
    await saveCall(this.caller, this.call.callId, this.context, this.transcript, seconds).catch((error) => console.warn('[voice] save failed', error instanceof Error ? error.message : error));
    // The founders get the recording and the notes on WhatsApp.
    const wav = this.recorder.wav();
    if (wav) await sendRecording({ workspaceId: this.call.workspaceId, callId: this.call.callId, leadId: this.caller.leadId, name: this.caller.name, phone: this.caller.phone, wav, seconds })
      .catch((error) => console.warn('[voice] recording failed', error instanceof Error ? error.message : error));
    this.finish();
  }
}
