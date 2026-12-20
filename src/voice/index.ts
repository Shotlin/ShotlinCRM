// The AI calling agent, as its own service so CRM deploys never cut a live call.
// AGENT_VOICE: off (default) | test (only AGENT_VOICE_TEST_PHONES) | on (every inbound WhatsApp call).
// AGENT_PHONE_LINE=bridge: calls we place go out on Sayan's own phone when its bridge is connected and free.
import Redis from 'ioredis';
import { getEnv } from '../server/env';
import { adminPhones } from '../server/agent/alert';
import { VOICE_CHANNEL } from '../server/voice/channel';
import { CallSession, sendMissedCallNote, type IncomingCall } from '../server/voice/session';
import { startPhoneServer, type PhoneCall } from '../server/voice/phone';
import { lineFor, PhoneBridge } from '../server/voice/bridge';
import { db } from '../server/db/client';
import { leads, workspaces } from '../server/db/schema';
import { and, eq } from 'drizzle-orm';
import { sendManualMessage } from '../server/services/messages/send';

const digits = (value: string) => value.replace(/\D/g, '');
const list = (value?: string) => (value ?? '').split(',').map(digits).filter(Boolean);
const live = new Map<string, CallSession>();
const bridge = new PhoneBridge<IncomingCall>();
const maxCalls = () => Number(process.env.CALL_MAX_CONCURRENT ?? 4);

// Calls we place ourselves (a callback, or telling a founder about a payment) are always allowed when on.
function wanted(phone: string, outbound = false) {
  const mode = process.env.AGENT_VOICE ?? 'off';
  const number = digits(phone);
  const testers = list(process.env.AGENT_VOICE_TEST_PHONES);
  if (mode === 'test') return testers.includes(number);
  if (mode !== 'on') return false;
  if (outbound) return true;
  // A founder calling the business number reaches the AI only when listed as a tester.
  if (adminPhones().map(digits).includes(number)) return testers.includes(number);
  return true;
}

async function main() {
  const subscriber = new Redis(getEnv().REDIS_URL, { maxRetriesPerRequest: null });
  const claims = new Redis(getEnv().REDIS_URL, { maxRetriesPerRequest: null });
  await subscriber.subscribe(VOICE_CHANNEL);
  console.log(`Shotlin voice agent is ready (mode ${process.env.AGENT_VOICE ?? 'off'}).`);
  subscriber.on('message', async (_channel, raw) => {
    let call: IncomingCall;
    try {
      call = JSON.parse(raw) as IncomingCall;
    } catch {
      return;
    }
    if ((!call.outbound && !call.sdpOffer) || !wanted(call.phone, call.outbound)) return;
    if (live.size >= maxCalls()) return console.warn('[voice] busy, leaving call to people', call.callId);
    // Only one copy of the service may take a call.
    if ((await claims.set(`shotlin:voice:claim:${call.callId}`, '1', 'EX', 3600, 'NX')) !== 'OK') return;
    if (call.outbound && lineFor(process.env.AGENT_PHONE_LINE, bridge.ready) === 'bridge') {
      const placed = bridge.dial(call.callId, call.phone, call, {
        answered: () => live.get(call.callId)?.answered(),
        failed: (outcome) => {
          console.log('[voice] phone dial did not connect', call.callId, outcome);
          // Nobody was rung (phone busy, or the dial never started): use WhatsApp instead. Otherwise they were rung.
          if (outcome === 'busy' || outcome === 'not_placed') void run(call);
          else void sendMissedCallNote(call);
        },
      });
      if (placed) return console.log('[voice] dialling on the phone', call.callId);
    }
    await run(call);
  });
  // Real phone calls arrive on their own door, from Vobiz or from Sayan's phone bridge.
  bridge.shouldTake = (phone) => live.size < maxCalls() && wanted(phone);
  startPhoneServer((call) => void phoneCall(call), bridge as PhoneBridge<unknown>);

  const stop = async () => {
    await Promise.all([...live.values()].map((session) => session.end('service stopping')));
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

// Tells the founders on WhatsApp that an AI call could not start, so a person can call instead.
async function alertFounders(call: IncomingCall, why: string) {
  const redis = new Redis(getEnv().REDIS_URL, { maxRetriesPerRequest: null });
  try {
    if ((await redis.set(`shotlin:voice:failalert:${digits(call.phone)}`, '1', 'EX', 600, 'NX')) !== 'OK') return;
  } finally {
    redis.disconnect();
  }
  const reason = /credit|quota/i.test(why) ? 'Sarvam voice credits are finished' : why.slice(0, 120);
  for (const phone of adminPhones()) {
    const [founder] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.workspaceId, call.workspaceId), eq(leads.phone, phone))).limit(1);
    if (founder) await sendManualMessage({ workspaceId: call.workspaceId, leadId: founder.id, body: `⚠️ AI call to ${call.name || call.phone} (${call.phone}) could not start: ${reason}. Please call them yourself now.`, clientIdempotencyKey: `agent:alert:callfail:${call.callId}:${phone}` }).catch(() => undefined);
  }
}

// One AI call from start to end. An outbound WhatsApp call gets its id only after it is placed, so keep the first id.
async function run(call: IncomingCall) {
  const id = call.callId;
  const session = new CallSession(call);
  live.set(id, session);
  try {
    await session.start();
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    console.error('[voice] could not answer', id, why);
    await session.end('start failed');
    // A customer we were calling must not be left waiting: the founders hear at once.
    if (call.outbound && !adminPhones().map(digits).includes(digits(call.phone))) await alertFounders(call, why).catch(() => undefined);
  }
  await session.done;
  live.delete(id);
}

async function phoneCall({ callId, phone, media, outbound, ref, bridge: onBridge }: PhoneCall) {
  try {
    // A call we asked the phone to dial: it was already approved when it was requested.
    const dialed = onBridge && outbound ? bridge.claim(ref) : undefined;
    if (dialed) {
      const running = run({ ...dialed.details, line: media });
      if (dialed.answered) live.get(dialed.details.callId)?.answered();
      return await running;
    }
    const [workspace] = await db.select({ id: workspaces.id }).from(workspaces).limit(1);
    if (!workspace || phone.length < 10 || live.size >= maxCalls() || !wanted(phone)) return void media.close();
    await run({ workspaceId: workspace.id, callId, phone, name: '', sdpOffer: '', outbound, line: media });
  } finally {
    if (onBridge) bridge.free(ref);
  }
}

main().catch((error) => {
  console.error('[voice] failed to start', error);
  process.exit(1);
});
