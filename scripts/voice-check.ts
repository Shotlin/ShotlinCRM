// Sarvam round trip without a phone: speak a line, hear it back, time it. Sends nothing to anyone.
import { downsample48to16 } from '../src/server/voice/audio';
import { SarvamListener, speak } from '../src/server/voice/sarvam';
import { think } from '../src/server/voice/brain';

(async () => {
  const line = 'नमस्ते सर, FullMart का price ₹3,000 per month है, plus GST।';
  let t = Date.now();
  const pcm = await speak(line);
  console.log(`voice: ${(pcm.length / 48).toFixed(0)} ms of audio in ${Date.now() - t} ms`);
  const heard: string[] = [];
  let ended = 0;
  const listener = new SarvamListener({ speechStart: () => undefined, final: (text) => { heard.push(text); ended = Date.now(); }, error: (m) => console.log('listener error', m) });
  await listener.open();
  const audio = downsample48to16(pcm);
  for (let at = 0; at < audio.length; at += 320) {
    listener.write(audio.subarray(at, at + 320));
    await new Promise((r) => setTimeout(r, 20));
  }
  const stopped = Date.now();
  for (let i = 0; i < 100; i += 1) {
    listener.write(new Int16Array(320));
    await new Promise((r) => setTimeout(r, 20));
    if (heard.length) break;
  }
  console.log('heard:', heard.join(' | '), `| final ${ended ? ended - stopped : -1} ms after speech`);
  listener.close();
  t = Date.now();
  let first = 0;
  let reply = '';
  await think({ context: 'No earlier chat: this is a new person.', messages: [{ role: 'user', content: 'मुझे grocery app चाहिए, price क्या है?' }], signal: AbortSignal.timeout(20_000), onText: (d) => { first ||= Date.now() - t; reply += d; } });
  console.log(`brain: first words ${first} ms, total ${Date.now() - t} ms\n${reply}`);
  process.exit(0);
})().catch((error) => { console.error('ERROR', error.message); process.exit(1); });
