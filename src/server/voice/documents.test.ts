import { expect, it } from 'vitest';
import { DocumentFlow } from './documents';

it.each(['एड्रेस अभी नहीं, मैं डॉक्यूमेंट सेंड करूँ तो उससे देख लो', 'address baad me', 'अभी नहीं', 'I will send a document, check it there', 'पता बाद में बताऊँगा'])('defers the address across turns for %s', (reply) => {
  const state = new DocumentFlow();
  state.hear('मुझे एग्रीमेंट चाहिए', '');
  expect(state.block('आपका address बता दीजिए।')).toBe(true);
  state.hear(reply, 'आपका address बता दीजिए।');
  expect(state.deferred).toBe(true);
  state.hear('पहले प्रपोजल कर दो', '');
  expect(state.kind).toBe('proposal');
  expect(state.block('अपना पूरा पता बताइए।')).toBe(true);
  expect(state.block('PIN code क्या है?')).toBe(true);
  expect(state.block('दुकान एक है या कई?')).toBe(false);
  expect(state.block('पता बाद में देख लेंगे।')).toBe(false);
});

it('never requires an address on a proposal and uses WhatsApp for agreement documents', () => {
  const state = new DocumentFlow();
  state.hear('send me a proposal', '');
  expect(state.block('What is your address?')).toBe(true);
  state.hear('agreement चाहिए', '');
  expect(state.block('पता बताइए।')).toBe(true);
  expect(state.block('address बता दीजिए।')).toBe(true);
});
