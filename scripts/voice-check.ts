// Synthetic call through the configured providers. No call placed and no tools executed.
import { downsample48to16, takeSentences } from '../src/server/voice/audio';
import { SarvamListener, streamSpeech } from '../src/server/voice/sarvam';
import { Playback } from '../src/server/voice/playback';
import { think } from '../src/server/voice/brain';

async function check() {
  const signal = AbortSignal.timeout(45_000);
  const line = 'मेरी एक किराने की दुकान है। मुझे grocery app और website चाहिए, monthly price क्या है?';
  const frames: Int16Array[] = [];
  const started = Date.now();
  for await (const batch of streamSpeech(line, signal)) {
    if (!frames.length) console.log('Initial TTS packet ms', Date.now() - started);
    frames.push(...batch.map(downsample48to16));
  }
  const heard: string[] = [];
  let lastVoice = 0;
  let final = 0;
  let partials = 0;
  let discarded = 0;
  const listener = new SarvamListener({
    speechStart: () => undefined,
    partial: () => { partials++; },
    discarded: () => { discarded++; },
    final: (text, at) => { heard.push(text); lastVoice = at; final = Date.now(); },
    error: (message) => console.warn('listener error', message),
  });
  try {
    await listener.open();
    for (let i = 0; i < frames.length + 125; i++) {
      signal.throwIfAborted();
      listener.write(frames[i] ?? new Int16Array(320));
      if (i >= frames.length + 40 && final && Date.now() - final >= 250) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally { listener.close(); }
  if (!heard.length) throw new Error('No caller speech accepted');
  console.log({ heard, partials, discarded, voiceToFinalMs: final - lastVoice });

  let firstToken = 0;
  let firstAudio = 0;
  let buffer = '';
  const audio = new Playback(signal, (batch, sent) => {
    if (!firstAudio && batch.some((frame) => frame.some((v) => Math.abs(v) > 100))) firstAudio = Date.now();
    batch.forEach(sent);
  });
  const brainStart = Date.now();
  await think({
    context: 'No earlier chat. Answer the price question without using tools.',
    messages: [{ role: 'user', content: heard.join(' ') }],
    signal,
    onText: (delta) => {
      firstToken ||= Date.now();
      const parts = takeSentences(buffer + delta);
      buffer = parts.rest;
      parts.sentences.forEach((part) => audio.add(part));
    },
  });
  if (buffer.trim()) audio.add(buffer.trim());
  await audio.finish();
  if (!firstAudio || !audio.complete) throw new Error('No complete spoken response');
  console.log({ reply: audio.spoken, firstTokenMs: firstToken - brainStart, finalToAudioMs: firstAudio - brainStart,
    estimatedVoiceToAudioMs: final - lastVoice + firstAudio - brainStart });
}

check().catch((error) => { console.error('ERROR', error.message); process.exitCode = 1; });
