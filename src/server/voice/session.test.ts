// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CallSession } from './session';
import { think } from './brain';
import { runTool, saveCall } from './memory';

let events: {
  speechStart(): void;
  partial(text: string, ms: number): void;
  final(text: string, at: number): void;
  discarded(): void;
};
const pause = vi.fn();
const stop = vi.fn();
let speaking = false;
vi.mock('./media', () => ({ CallMedia: class {
  peer = { connectionState: 'connected', connectionStateChange: { subscribe: vi.fn() } };
  answer = vi.fn();
  pause = pause;
  stopSpeaking = stop;
  get speaking() { return speaking; }
  play(frames: Int16Array[], sent: () => void) { frames.forEach(sent); }
  close = vi.fn();
} }));
vi.mock('./sarvam', () => ({
  SarvamListener: class {
    constructor(handlers: typeof events) { events = handlers; }
    open() {}
    close() {}
  },
  streamSpeech: async function* () { yield [new Int16Array(960)]; },
}));
vi.mock('../db/client', () => ({ db: { select: () => ({ from: () => ({ where: () => Object.assign([], { limit: () => [] }) }) }) } }));
vi.mock('../db/schema', () => ({ agentPriceRequests: {}, whatsappCalls: {} }));
vi.mock('../integrations/whatsapp/send', () => ({ cloudCallAction: vi.fn(async () => {}) }));
vi.mock('../services/calls', () => ({ markCall: vi.fn() }));
vi.mock('../services/messages/send', () => ({}));
vi.mock('../realtime', () => ({}));
vi.mock('./recorder', () => ({ CallRecorder: class { begin() {} wav() { return null; } } }));
vi.mock('./memory', () => ({
  findOrCreateCaller: () => ({ phone: 'test' }), contextPack: () => '', founderCaller: () => false,
  runTool: vi.fn(async () => 'ready'), saveCall: vi.fn(async () => {}),
}));
vi.mock('./brain', () => ({ think: vi.fn() }));
const response = { content: [], toolCalls: [], stopReason: 'end_turn' };
const action = { ...response, toolCalls: [{ id: '1', name: 'send_on_whatsapp', input: { item: 'website' } }] };
let call: CallSession;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  speaking = false;
  vi.mocked(think).mockResolvedValue(response);
  call = new CallSession({ workspaceId: 'test', callId: 'test', name: 'test', phone: 'test', sdpOffer: '' });
  const starting = call.start();
  await vi.advanceTimersByTimeAsync(1000);
  await starting;
  vi.mocked(think).mockClear();
});
afterEach(async () => {
  await call.end('test');
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const final = (text: string) => events.final(text, Date.now());

it('does not respond to silence, noise, backchannels or ghost proposal requests without audio', async () => {
  speaking = true;
  events.speechStart();
  events.partial('okay', 350);
  final('जी हाँ');
  expect(pause).not.toHaveBeenCalledWith(true);
  events.speechStart();
  events.partial('send the proposal', 60);
  events.discarded();
  expect(stop).not.toHaveBeenCalled();
  speaking = false;
  await vi.advanceTimersByTimeAsync(34000);
  expect(think).not.toHaveBeenCalled();
  expect(runTool).not.toHaveBeenCalled();
  expect(vi.mocked(saveCall).mock.calls[0][3]).toEqual([]);
});

it('pauses and resumes on a false interruption without losing queued words', async () => {
  speaking = true;
  events.speechStart();
  events.partial('दो दुकान', 350);
  expect(pause).toHaveBeenLastCalledWith(true);
  await vi.advanceTimersByTimeAsync(1700);
  expect(pause).toHaveBeenLastCalledWith(false);
  expect(stop).not.toHaveBeenCalled();
  expect(think).not.toHaveBeenCalled();
});

it('joins a long Hindi turn and cancels an obsolete action on correction', async () => {
  let release!: () => void;
  vi.mocked(think).mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(action); }));
  final('मुझे एक दुकान के लिए app चाहिए और');
  await vi.advanceTimersByTimeAsync(350);
  events.speechStart();
  events.partial('एक website', 300);
  await vi.advanceTimersByTimeAsync(550);
  expect(think).not.toHaveBeenCalled();
  final('एक website भी चाहिए।');
  expect(think).toHaveBeenCalledOnce();
  expect(vi.mocked(think).mock.calls[0][0].messages.at(-1)?.content).toEqual([{ type: 'text', text: 'मुझे एक दुकान के लिए app चाहिए और एक website भी चाहिए।' }]);
  final('रुकिए, website मत भेजिए।');
  release();
  await vi.advanceTimersByTimeAsync(10);
  expect(think).toHaveBeenCalledTimes(2);
  expect(runTool).not.toHaveBeenCalled();
});

it('keeps tool-only turns out of the readback and records the actual spoken question', async () => {
  const question = 'Single vendor grocery. Proposal भेज दूँ?';
  vi.mocked(think).mockResolvedValueOnce({ ...response, toolCalls: [{ id: '1', name: 'prepare_proposal', input: {} }] })
    .mockImplementationOnce(async ({ onText }) => { onText(question); return response; })
    .mockResolvedValueOnce({ ...response, toolCalls: [{ id: '2', name: 'send_prepared_proposal', input: {} }] });
  final('proposal चाहिए');
  await vi.advanceTimersByTimeAsync(10);
  final('भेज दो');
  await vi.advanceTimersByTimeAsync(10);
  expect(vi.mocked(runTool).mock.calls[1][4].readback).toBe(question);
  await call.end('test');
  expect(vi.mocked(saveCall).mock.calls[0][3]).toContainEqual({ who: 'agent', text: question });
});

it('isolates a quality test from sales actions and saved call notes', async () => {
  await call.end('test');
  vi.clearAllMocks();
  call = new CallSession({ workspaceId: 'test', callId: 'test', name: 'test', phone: 'test', sdpOffer: '', asClient: true, qualityTest: true });
  const starting = call.start();
  await vi.advanceTimersByTimeAsync(1000);
  await starting;
  vi.mocked(think).mockResolvedValueOnce(action);
  final('website भेजो');
  await vi.advanceTimersByTimeAsync(10);
  await call.end('test');
  expect(runTool).not.toHaveBeenCalled();
  expect(saveCall).not.toHaveBeenCalled();
});

it('suppresses repeated address questions after a document deferral and preserves the proposal', async () => {
  vi.mocked(think).mockImplementation(async ({ onText }) => {
    onText('अपना address बता दीजिए।');
    return response;
  });
  final('पहले proposal बनाओ। एड्रेस अभी नहीं, document से देख लो।');
  await vi.advanceTimersByTimeAsync(10);
  expect(vi.mocked(think).mock.calls[0][0].context).toContain('Address deferred');
  final('Grocery single vendor चाहिए।');
  await vi.advanceTimersByTimeAsync(10);
  expect(vi.mocked(think).mock.calls[1][0].context).toContain('Address deferred');
  await call.end('test');
  const lines = vi.mocked(saveCall).mock.calls[0][3];
  expect(JSON.stringify(lines)).not.toContain('अपना address');
  expect(JSON.stringify(lines)).toContain('पहले proposal');
  expect(runTool).not.toHaveBeenCalled();
});
