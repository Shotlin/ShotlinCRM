import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmedDemo, directTopic, lookupCallFact } from './call-facts';
import { customerProposalTools, think } from './brain';
import { forSpeech } from './speech-text';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('caller questions', () => {
  it.each([
    ['आप कौन बात कर रहे?', 'identity'],
    ['आप कौन बोल रहे हैं?', 'identity'],
    ['Aap kaun bol rahe ho?', 'identity'],
    ['Who is this?', 'identity'],
    ['आप AI बात कर रहे हो?', 'automation'],
    ['Are you an AI?', 'automation'],
    ['मेरा Play Store के अंदर upload होगा कि आपके Play Store के अंदर?', 'publishing'],
    ['Play Store की registration fee कितनी है?', 'play_fee'],
    ['Apple Developer का account किसका होगा?', 'apple'],
    ['Server उसके बाद किसका रहेगा?', 'hosting'],
    ['कितना order daily?', 'orders'],
    ['How many daily users?', 'users'],
    ['Third party charges है?', 'third_party'],
    ['WhatsApp OTP recharge कितना?', 'otp'],
    ['DLT registration का खर्च?', 'sms'],
    ['OTP के लिए SMS वाला option समझाइए।', 'sms'],
    ['WhatsApp OTP कैसे होगा?', 'otp'],
    ['OTP कैसे होगा?', 'otp_options'],
    ['WhatsApp OTP नहीं आ रहा है', undefined],
    ['How much customer are you acquire?', 'clients'],
    ['कितना company को deliver किया है?', 'clients'],
    ['आपने कितनी कंपनी को deliver किया है?', 'clients'],
    ['मुझे एक महीने बाद।', 'timing'],
    ['अगले महीने delivery होगी?', undefined],
    ['आप AI वाला app बना सकते हैं?', undefined],
    ['Demo भेज दो', undefined],
    ['server किसका होगा और demo भेज दो', undefined],
    ['Play store किसका होगा और server किसका होगा?', undefined],
  ])('%s', (input, topic) => expect(directTopic(input)).toBe(topic));

  it('uses the caller’s own last question for a short follow-up', () => {
    expect(directTopic('कितना खर्चा आएगा?', 'Server उसके बाद किसका रहेगा?')).toBe('server_budget');
    expect(directTopic('कितना खर्चा आएगा?', 'मुझे एक app चाहिए')).toBeUndefined();
    expect(directTopic('कितना खर्चा आएगा?', 'subscription server?')).toBeUndefined();
  });

  it('gives the calling-team introduction without triggering generation', async () => {
    const onText = vi.fn();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const out = await think({ context: '', messages: [{ role: 'user', content: [{ type: 'text', text: 'आप कौन बात कर रहे?' }] }], signal: new AbortController().signal, onText });
    expect(forSpeech(onText.mock.calls[0][0])).toBe('मैं शॉटलिन का कॉलिंग मेंबर अर्जुन बोल रहा हूँ।');
    expect(out.toolCalls).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps orders separate from users and expires promotional pricing', () => {
    const orders = lookupCallFact('orders', 'कितने orders?');
    expect(orders).toContain('load test');
    expect(orders).not.toContain('users');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20'));
    expect(lookupCallFact('server_budget', 'Server price?')).toContain('two years');
    vi.setSystemTime(new Date('2027-02-01'));
    expect(lookupCallFact('server_budget', 'Server price?')).not.toContain('eleven hundred');
    expect(lookupCallFact('__proto__', 'test')).toBeNull();
    expect(customerProposalTools.map((tool) => tool.name)).not.toContain('promise_discount');
  });

  it('offers a demo unless a real WhatsApp showcase was sent', () => {
    const row = { state: 'sent', direction: 'outbound', providerMessageId: 'wamid', body: 'https://dealkr.com/home' };
    expect(confirmedDemo(row)).toBe(true);
    for (const change of [{ direction: 'inbound' }, { state: 'failed' }, { state: 'queued' }, { providerMessageId: null }, { body: 'demo sent' }]) {
      expect(confirmedDemo({ ...row, ...change })).toBe(false);
    }
    expect(lookupCallFact('clients', 'कितने clients?', false)).toContain('भेज दूँ?');
    expect(lookupCallFact('clients', 'कितने clients?', true)).toContain('भेजा गया था');
    expect(lookupCallFact('clients', 'कितने clients?', false, true)).not.toContain('भेज');
  });

  it('reads a verified lookup from the model once, without a second generation', async () => {
    vi.stubEnv('CALL_BRAIN', 'sarvam');
    vi.stubEnv('SARVAM_API_KEY', 'test');
    const delta = { tool_calls: [{ id: 'id', function: { name: 'lookup_call_facts', arguments: '{"topic":"sms"}' } }] };
    const fetch = vi.fn(async () => new Response('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: 'tool_calls' }] })));
    vi.stubGlobal('fetch', fetch);
    const onText = vi.fn();
    const result = await think({ context: '', messages: [{ role: 'user', content: 'What if we use text messages instead?' }], qualityTest: true, signal: new AbortController().signal, onText });
    expect(result.toolCalls).toHaveLength(0);
    expect(fetch).toHaveBeenCalledOnce();
    expect(onText).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('DLT registration'));
  });
});

it('keeps short questions in order and resolves the follow-up cost in the same turn', async () => {
  const onText = vi.fn();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await think({ context: '', messages: [{ role: 'user', content: 'Play Store किसका होगा और server किसका रहेगा? कितना खर्चा आएगा?' }], signal: new AbortController().signal, onText });
  const answer = onText.mock.calls[0][0];
  expect(answer).toMatch(/Google Play.*server.*Hostinger/);
  expect(fetch).not.toHaveBeenCalled();
});

describe('technical and growth questions', () => {
  it.each([
    ['कितने दिन के अंदर आप इसको डिलीवरी करेंगे?', 'delivery'],
    ['How long will the app take?', 'delivery'],
    ['आप template यूज़ करते हो?', 'design'],
    ['क्या Play Store में app बैन हो सकता है?', 'store_review'],
    ['मैप्स के लिए क्या यूज़ करोगे?', 'maps'],
    ['Ola maps free limit के बाद कितना खर्च आएगा?', 'map_cost'],
    ['Maps के दो account बनाओगे?', 'map_quota'],
    ['मुझे वेबसाइट चाहिए तो कितना प्राइस में हो जाएगा?', 'website'],
    ['FullMart में website included है?', 'included_site'],
    ['ई-कॉमर्स website with orders price?', undefined],
    ['POS सिस्टम किस टाइप का है?', 'pos'],
    ['POS से कमाई कैसे करें?', 'vendor_income'],
    ['वेंडर के लिए क्या रहेगा?', 'vendor'],
    ['Vendor app में बोलकर stock बदल सकता है?', 'vendor_voice'],
    ['maintenance कौन करेगा?', 'support'],
    ['Marketplace business कैसे करें?', 'marketplace_growth'],
    ['How do I grow my single shop?', 'shop_growth'],
    ['brand collaboration कैसे करें?', 'advertising'],
    ['कितने दिन में order delivery होगी?', undefined],
  ])('%s', (q, topic) => expect(directTopic(q)).toBe(topic));

  it('relates the business question to the previous turn', () => {
    expect(directTopic('इसको बिजनेस कैसे करें?', 'मेरी एक दुकान है')).toBe('shop_growth');
    expect(directTopic('इसको बिजनेस कैसे करें?', 'मुझे multi vendor चाहिए')).toBe('marketplace_growth');
    expect(directTopic('इसको बिजनेस कैसे करें?')).toBeUndefined();
  });
});

it('gives practical short answers to the grocery pilot follow-ups', () => {
  for (const [question, expected] of [
    ['मेरा किराने का काम है, online orders बढ़ाने के लिए शुरुआत कहाँ से करूँ?', 'shop_growth'],
    ['मेरे पास सिर्फ एक दुकान है, दोनों plans में क्या फ़र्क है?', 'plans'],
    ['मेरे इलाके में दस दुकानें हैं, उन्हें कैसे जोड़ूँ?', 'onboarding'],
    ['restaurant POS कैसा होगा?', 'service_pos'],
  ]) {
    expect(directTopic(question), question).toBe(expected);
    expect(lookupCallFact(expected, question)!.length).toBeLessThan(170);
  }
});
