// Two call legs on this machine: one plays a tone like a caller, the other hears it and answers with a tone.
// Run: npx tsx scripts/voice-loopback.ts
import { toFrames } from '../src/server/voice/audio';
import { CallMedia } from '../src/server/voice/media';

const tone = (ms: number, hz: number) =>
  Int16Array.from({ length: (48_000 * ms) / 1000 }, (_, i) => Math.round(Math.sin((2 * Math.PI * hz * i) / 48_000) * 9000));

(async () => {
  const caller = new CallMedia();
  const agent = new CallMedia();
  let agentHeard = 0;
  let callerHeard = 0;
  agent.onAudio = (pcm) => { agentHeard += pcm.length; };
  caller.onAudio = (pcm) => { callerHeard += pcm.length; };

  const offer = await caller.offer();
  const answer = await agent.answer(offer);
  await caller.peer.setRemoteDescription({ type: 'answer', sdp: answer });
  for (let i = 0; i < 50 && caller.peer.connectionState !== 'connected'; i += 1) await new Promise((r) => setTimeout(r, 100));
  console.log('connection:', caller.peer.connectionState, agent.peer.connectionState);

  const started = Date.now();
  caller.play(toFrames(tone(2000, 440)));
  agent.play(toFrames(tone(2000, 660)));
  await new Promise((r) => setTimeout(r, 2600));
  // 2 s at 16 kHz is 32,000 samples heard by each side.
  console.log(`agent heard ${(agentHeard / 16).toFixed(0)} ms, caller heard ${(callerHeard / 16).toFixed(0)} ms in ${Date.now() - started} ms`);
  await caller.close();
  await agent.close();
  process.exit(agentHeard > 16_000 * 1.5 && callerHeard > 16_000 * 1.5 ? 0 : 1);
})().catch((error) => { console.error('FAILED', error); process.exit(1); });
