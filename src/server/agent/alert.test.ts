// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { briefFounders } from './alert';

const m = vi.hoisted(() => ({ send: vi.fn(), queue: vi.fn(), last: vi.fn() }));
vi.mock('../db/client', () => ({ db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: 'founder' }] }) }) }) } }));
vi.mock('../services/messages/send', () => ({ sendManualMessage: m.send }));
vi.mock('../services/messages/window-policy', () => ({ lastReply: m.last }));
vi.mock('./owner-updates', () => ({ queueOwnerUpdate: m.queue }));
vi.mock('./ring', () => ({ ringFounder: vi.fn() }));

const brief = { workspaceId: 'w', leadId: 'lead', name: 'Asha', phone: '+910000000001', kind: 'ready' as const, why: 'wants to talk to you', need: 'Cosmetic\nshop', lastMessages: ['call fix kijiye'], replied: '' };
beforeEach(() => { vi.stubEnv('AGENT_ADMIN_PHONE', '+911,+912'); m.queue.mockResolvedValue(undefined); m.send.mockResolvedValue({}); });
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it('sends the full brief to both founders at once while their window is open', async () => {
  m.last.mockResolvedValue({ id: 'x', at: new Date() });
  expect(await briefFounders(brief)).toBe(true);
  expect(m.send).toHaveBeenCalledTimes(2);
  expect(m.send.mock.calls[0][0].body).toContain('HOT LEAD: wants to talk to you');
  expect(m.send.mock.calls[0][0].waTemplate).toBeUndefined();
  expect(m.queue).not.toHaveBeenCalled();
});
it('uses the approved template after 24 hours, with one-line values', async () => {
  m.last.mockResolvedValue({ id: 'x', at: new Date(Date.now() - 47 * 3_600_000) });
  expect(await briefFounders(brief)).toBe(true);
  expect(m.send.mock.calls[0][0].waTemplate).toEqual({ name: 'shotlin_lead_alert', language: 'en', variables: ['Asha', '+910000000001', 'Cosmetic shop', 'call fix kijiye'] });
  expect(m.send.mock.calls[0][0].body).toContain('Phone: +910000000001');
});
it('holds the brief with the other updates when it cannot be sent, and says so', async () => {
  m.last.mockResolvedValue(undefined);
  m.send.mockRejectedValue(new Error('closed'));
  expect(await briefFounders(brief)).toBe(false);
  expect(m.queue).toHaveBeenCalledTimes(2);
});
