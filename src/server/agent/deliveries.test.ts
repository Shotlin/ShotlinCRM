import { expect, it } from 'vitest';
import { deliveries } from './deliveries';

it('packs a demo, reply, details and pending proposal into a single ordered delivery', () => {
  expect(deliveries('answer', 'details', 'demo', 'proposal')).toEqual([
    { body: 'demo\n\nanswer\n\ndetails\n\nproposal', suffix: '' },
  ]);
  expect(deliveries('reply', 'dealkr.com/home', 'demo')).toEqual([{ body: 'reply\n\ndealkr.com/home', suffix: '' }]);
});

it('keeps long paragraphs and retry keys intact', () => {
  const text = 'a'.repeat(3898);
  expect(deliveries(text, 'url', 'demo', 'quote')).toEqual([
    { body: 'demo', suffix: ':showcase' },
    { body: text, suffix: '' },
    { body: 'url\n\nquote', suffix: ':2' },
  ]);
});
