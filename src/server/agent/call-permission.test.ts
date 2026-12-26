// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { requestPermission } from './founder-actions';

const m = vi.hoisted(() => ({ set: vi.fn(), eval: vi.fn(), send: vi.fn() }));
vi.mock('../realtime', () => ({ getPublisher: () => m }));
vi.mock('../db/client', () => ({ db: {} }));
vi.mock('../services/messages/send', () => ({ sendInternalMessage: m.send }));
vi.mock('./alert', () => ({}));
vi.mock('./brain', () => ({}));

it('queues one interactive message with IST meeting time and does not chase a pending request', async () => {
  m.set.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);
  const date = new Date('2099-03-01T11:30:00.000Z');
  expect(await requestPermission('w', 'l', 'booking', date)).toBe(true);
  expect(await requestPermission('w', 'l', 'repeat', date)).toBe(false);
  expect(m.send).toHaveBeenCalledTimes(1);
  const payload = m.send.mock.calls[0][0];
  expect(payload.clientIdempotencyKey).toBe('agent:permission:booking');
  expect(payload.body).toContain('5:00');
  expect(payload.body).toContain('Allow');
  expect(payload.body.length).toBeLessThan(100);
});

it('releases only its own lock if queueing is refused', async () => {
  m.set.mockResolvedValueOnce('OK');
  m.send.mockRejectedValueOnce(new Error('closed'));
  await expect(requestPermission('w', 'other', 'request')).rejects.toThrow('closed');
  const [key, token] = m.set.mock.calls.at(-1)!;
  expect(m.eval).toHaveBeenCalledWith(expect.any(String), 1, key, token);
});
