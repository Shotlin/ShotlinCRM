// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { flushRecordings } from './recorder';
const m = vi.hoisted(() => ({ query: vi.fn(), send: vi.fn(), del: vi.fn(), batch: vi.fn(), digest: false }));
vi.mock('../db/client', () => ({ pool: { query: m.batch }, db: { select: () => ({ from: () => ({ where: () => ({ limit: m.query }) }) }) } }));
vi.mock('../agent/alert', () => ({ adminPhones: () => ['owner'] }));
vi.mock('../storage', () => ({}));
vi.mock('../services/messages/send', () => ({ sendManualMessage: m.send }));
vi.mock('../realtime', () => ({ getPublisher: () => ({
  hgetall: () => ({ rec: JSON.stringify({ callId: 'rec', leadId: 'cust', mediaId: 'audio', seconds: 9, digestKey: m.digest ? 'summary' : undefined }) }), hdel: m.del,
}) }));

it('queues a closed-window recording for the owner only and releases it on reopening', async () => {
  m.query.mockResolvedValue([{ name: 'Customer', phone: 'demo', body: 'Summary\nTranscript: private' }]);
  await flushRecordings('w', { id: 'wrong', phone: 'other' });
  expect(m.send).not.toHaveBeenCalled();
  m.send.mockRejectedValueOnce(new Error('24-hour window closed')).mockResolvedValue({});
  await flushRecordings('w', { id: 'owner', phone: 'owner' });
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(m.del).not.toHaveBeenCalled();
  await flushRecordings('w', { id: 'owner', phone: 'owner' });
  expect(m.send.mock.calls[1][0].body).not.toContain('private');
  expect(m.send.mock.calls[2][0].mediaId).toBe('audio');
  expect(m.del).toHaveBeenCalledOnce();
});

it('sends only audio after the owner requests a digest containing the summary',async()=>{
  m.digest=true;
  m.send.mockClear();
  m.del.mockClear();
  m.batch.mockResolvedValueOnce({rowCount:1,rows:[{batch_key:null}]}).mockResolvedValueOnce({rowCount:1,rows:[{batch_key:'digest'}]});
  await flushRecordings('w',{id:'owner',phone:'owner'});
  expect(m.send).not.toHaveBeenCalled();
  expect(m.del).not.toHaveBeenCalled();
  await flushRecordings('w',{id:'owner',phone:'owner'});
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(m.send.mock.calls[0][0].mediaId).toBe('audio');
  expect(m.del).toHaveBeenCalledTimes(1);
  m.digest=false;
});
