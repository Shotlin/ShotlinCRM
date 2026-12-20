import { describe, expect, it } from 'vitest';
import { FRAME_SAMPLES, createOpus, downsample48to16, readWav, takeSentences, toFrames, upsampleTo48 } from './audio';

const tone = (samples: number, rate: number) => Int16Array.from({ length: samples }, (_, i) => Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000));

describe('call audio', () => {
  it('encodes and decodes a 20 ms Opus frame', () => {
    const opus = createOpus();
    const packet = opus.encode(tone(FRAME_SAMPLES, 48_000));
    expect(packet.length).toBeGreaterThan(5);
    expect(opus.decode(packet).length).toBe(FRAME_SAMPLES);
    opus.close();
  });

  it('resamples between call and speech rates', () => {
    expect(downsample48to16(tone(960, 48_000)).length).toBe(320);
    expect(upsampleTo48(tone(240, 24_000), 24_000).length).toBe(480);
    expect(upsampleTo48(tone(160, 16_000), 16_000).length).toBe(480);
  });

  it('cuts audio into padded 20 ms frames', () => {
    const frames = toFrames(new Int16Array(2_000));
    expect(frames).toHaveLength(3);
    expect(frames.every((frame) => frame.length === FRAME_SAMPLES)).toBe(true);
  });

  it('reads a mono WAV', () => {
    const data = Buffer.alloc(8);
    data.writeInt16LE(1000, 0);
    const header = Buffer.alloc(44);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(36 + data.length, 4);
    header.write('WAVE', 8, 'ascii');
    header.write('fmt ', 12, 'ascii');
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(24_000, 24);
    header.writeUInt32LE(48_000, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36, 'ascii');
    header.writeUInt32LE(data.length, 40);
    const wav = readWav(Buffer.concat([header, data]));
    expect(wav.rate).toBe(24_000);
    expect(wav.pcm[0]).toBe(1000);
    expect(wav.pcm.length).toBe(4);
  });

  it('speaks each sentence as soon as it is complete', () => {
    expect(takeSentences('Namaste sir. Aap kaise hain? Bataiye')).toEqual({ sentences: ['Namaste sir.', 'Aap kaise hain?'], rest: ' Bataiye' });
    expect(takeSentences('हाँ जी। हम बनाते हैं')).toEqual({ sentences: ['हाँ जी।'], rest: ' हम बनाते हैं' });
    expect(takeSentences('₹3,000 per month.').sentences).toEqual(['₹3,000 per month.']);
  });
});

it('streams long clauses without dropping the prefix or breaking digits', () => {
  expect(takeSentences('Your price is ₹5,000.')).toEqual({ sentences: [], rest: 'Your price is ₹5,000.' });
  expect(takeSentences('Your price is ₹5,000.50. Next').sentences).toEqual(['Your price is ₹5,000.50.']);
  const first = 'आपकी दुकान के orders सीधे dashboard में आएँगे,';
  expect(takeSentences(first + ' उसके बाद')).toEqual({ sentences: [first], rest: ' उसके बाद' });
  expect(takeSentences('[slow. smile] Hi!').sentences).toEqual(['[slow. smile] Hi!']);
});
