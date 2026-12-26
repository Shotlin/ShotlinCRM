// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any -- a stand-in for the whole database client */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getTableName } from 'drizzle-orm';

const m = vi.hoisted(() => ({ ask: vi.fn(), brief: vi.fn(), send: vi.fn(), rows: [] as any[], tags: [] as string[], runs: [] as any[], profile: {} as any }));
const lead = () => ({ id: 'lead', workspaceId: 'w', name: 'Asha', phone: '+910000000001', tags: [...m.tags], clientId: null, company: '', initialMessage: 'Hi' });
vi.mock('../db/client', () => {
  const answer = (table: string, fields: any) => table === 'leads' ? [lead()] : table === 'agent_runs' ? [{ count: 0 }] : table === 'messages' ? (fields?.direction ? m.rows : fields?.state ? [{ state: 'sent' }] : []) : [];
  const chain = (value: any): any => new Proxy(() => undefined, {
    get: (_, key) => key === 'then' ? (ok: any, no: any) => Promise.resolve(value).then(ok, no) : key === 'catch' ? (no: any) => Promise.resolve(value).catch(no) : () => chain(value),
  });
  return {
    pool: { query: async () => ({ rows: [], rowCount: 0 }) },
    db: {
      select: (fields?: any) => ({ from: (table: any) => chain(answer(getTableName(table), fields)) }),
      insert: (table: any) => ({ values: (value: any) => { if (getTableName(table) === 'agent_runs') m.runs.push(value); return chain([]); } }),
      update: () => ({ set: () => chain([]) }),
    },
  };
});
vi.mock('./brain', () => ({ askClaude: m.ask }));
vi.mock('./alert', () => ({ adminPhones: () => ['+911'], briefFounders: m.brief }));
vi.mock('./sales-store', () => ({ profile: async () => m.profile, updateFacts: async () => undefined }));
vi.mock('./owner-updates', () => ({ queueOwnerUpdate: vi.fn(), flushOwnerUpdates: vi.fn() }));
vi.mock('./owner', () => ({ runOwner: vi.fn() }));
vi.mock('./price', () => ({ askPrice: async () => undefined, leadPrices: async () => [] }));
vi.mock('./cache', async (original) => ({ ...(await original<typeof import('./cache')>()), cacheableQuestion: () => null, cachedAnswer: async () => null, rememberAnswer: async () => undefined }));
vi.mock('./founder-actions', () => ({ CALL_TAG: 'call', founderTask: async () => null }));
vi.mock('./voice', () => ({ transcribeVoiceNote: async () => null }));
vi.mock('../voice/callback', () => ({ handleCallWish: async () => false }));
vi.mock('../realtime', () => ({ publishChange: async () => undefined }));
vi.mock('../services/push', () => ({ notifyWorkspace: async () => undefined }));
vi.mock('../services/messages/send', () => ({ sendManualMessage: m.send }));
vi.mock('../payments/review', () => ({ flushProofs: async () => 0 }));
vi.mock('../payments/send', () => ({ sendClosingPayment: async () => false, sendPaymentRequest: async () => false }));
vi.mock('../payments/claim', () => ({ handleBillingDetails: async () => false, handleFounderDecision: async () => null, handlePaymentClaim: async () => false }));
vi.mock('../proposals/send', () => ({ PENDING_TAG: 'pending', latestProposal: async () => null, makeProposal: vi.fn(), proposalLink: vi.fn() }));
vi.mock('../agreements/intake', () => ({ agreementIntake: async () => false, requestDocuments: 'Send your GST certificate' }));
vi.mock('../agreements/ask', () => ({ ASK_ON_REPLY: 'agreement-ask', askAgreementDetails: vi.fn() }));
import { runAgent } from './run';

const QUESTION = 'Kya aap agreement banwana chahte hain?';
const say = (...texts: string[]) => {
  m.rows = texts.map((text, i) => ({ id: `m${i}`, providerId: `wamid.${i}`, direction: text.startsWith('>') ? 'outbound' : 'inbound', kind: 'text', body: text.replace(/^> ?/, ''), key: text.startsWith('>') ? 'agent:x' : null, state: 'read', file: null, sentAt: new Date(Date.now() - (texts.length - i) * 60_000) })).reverse();
  return runAgent({ workspaceId: 'w', leadId: 'lead', messageId: `m${texts.length - 1}` });
};
const reply = (extra: object = {}) => ({ reply: 'Bilkul, bataiye kaunsa module pehle chahiye.', group: 'interested', handover: false, reason: 'x', model: 'sonnet', ready: false, brief: '• Business: cosmetics', ...extra });
const sent = () => m.send.mock.calls.map((call) => call[0].body as string);
beforeEach(() => { vi.stubEnv('AGENT_MODE', 'auto'); vi.stubEnv('AGENT_HUMAN_PAUSE_HOURS', '0.17'); vi.spyOn(console, 'error').mockImplementation(() => undefined); m.tags = ['ai:interested']; m.runs = []; m.profile = {}; m.brief.mockResolvedValue(true); m.send.mockResolvedValue({ messageId: 's' }); });
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it('alerts the founders when a customer asks for one, without any approval in Sales Control', async () => {
  m.ask.mockResolvedValue(reply());
  await say('Hi', '> Hello', 'Nhi mujhe sayan se bat krni hai');
  expect(m.brief).toHaveBeenCalledTimes(1);
  expect(m.brief.mock.calls[0][0]).toMatchObject({ phone: '+910000000001', why: 'wants to talk to you', need: '• Business: cosmetics' });
});
it('alerts for a lead the AI finds ready to start', async () => {
  m.ask.mockResolvedValue(reply({ ready: true }));
  await say('Hi', '> Hello', 'Cosmetic shop hai, January se chahiye');
  expect(m.brief).toHaveBeenCalledTimes(1);
});
it('stays quiet about an ordinary question and about someone selling to us', async () => {
  m.ask.mockResolvedValue(reply());
  await say('Hi', '> Hello', 'Website bhi milegi kya');
  m.ask.mockResolvedValue(reply({ group: 'not_buyer', reply: '' }));
  await say('Hi', '> Hello', 'Call me, I sell developer accounts');
  expect(m.brief).not.toHaveBeenCalled();
});
it('still alerts when the AI fails, and tells the customer only what really happened', async () => {
  m.ask.mockRejectedValue(new Error('down'));
  await say('Hi', '> Hello', 'Can you arrange a call please, sayan sir');
  expect(m.brief).toHaveBeenCalledTimes(1);
  expect(sent().join()).toMatch(/pahuncha di|passed your message/);
  m.send.mockClear(); m.brief.mockResolvedValue(false);
  await say('Hi', '> Hello', 'Can you arrange a call please, sayan sir');
  expect(sent().join()).not.toMatch(/pahuncha di|passed your message/);
});
it('answers the question instead of asking about the agreement again', async () => {
  m.ask.mockResolvedValue(reply({ agreement: 'ask', reply: 'Sir, app free nahi hai. Monthly plan ₹5,000 per month hai.' }));
  await say('Hi', `> ${QUESTION}`, 'Mujhe bhi paise dena hoga kya');
  expect(sent()).toEqual(['Sir, app free nahi hai. Monthly plan ₹5,000 per month hai.']);
});
it('moves on after yes to the agreement and tells the founders', async () => {
  m.ask.mockResolvedValue(reply({ agreement: 'ask' }));
  await say('Hi', `> ${QUESTION}`, 'Ha');
  expect(sent()).toEqual(['Send your GST certificate']);
  expect(m.brief.mock.calls[0][0].why).toBe('wants the agreement');
});
it('rewrites a reply that was already sent, and hands over when it cannot', async () => {
  const old = 'Aapka kaunsa business hai, sir?';
  m.ask.mockResolvedValueOnce(reply({ reply: old })).mockResolvedValueOnce(reply({ reply: 'Haan, mobile store ke liye Shop module sahi rahega.' }));
  await say('Hi', `> ${old}`, 'Mobile store');
  expect(sent()).toEqual(['Haan, mobile store ke liye Shop module sahi rahega.']);
  m.send.mockClear();
  m.ask.mockResolvedValue(reply({ reply: old }));
  await say('Hi', `> ${old}`, 'Mobile store');
  expect(sent()).toEqual([]);
  expect(m.runs.at(-1)).toMatchObject({ status: 'closed', handover: true });
});
