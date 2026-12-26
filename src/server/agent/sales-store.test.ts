// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { canCall, spending } from './sales-store';
const m = vi.hoisted(() => ({ query: vi.fn(), report: vi.fn() }));
vi.mock('../db/client', () => ({ pool: { query: m.query } }));
vi.mock('../costing/report', () => ({ report: m.report }));
beforeEach(() => vi.resetAllMocks());
it('blocks an unqualified call and expires explicit consent', async () => {
  const row = {
    tags: [],
    phone: '919900000000',
    facts: {
      intent: 'buy',
      business: 'Store',
      requirement: 'Grocery',
      timeline: 'Today',
      vendor: 'single',
      modules: 'grocery',
    },
    consent_at: new Date(),
  };
  m.query.mockResolvedValue({ rows: [row] });
  expect(await canCall('w', 'id', true)).toBe(true);
  row.consent_at = new Date(Date.now() - 610000);
  expect(await canCall('w', 'id', true)).toBe(false);
  row.facts.business = '';
  expect(await canCall('w', 'id')).toBe(false);
});
it('warns at 80 percent and pauses at the limit or with unknown billing', async () => {
  m.query.mockResolvedValue({ rows: [{ daily: 10, monthly: 100 }] });
  for (const [spend, known, warning, paused] of [
    [7, true, false, false],
    [8, true, true, false],
    [10, true, true, true],
    [0, false, false, true],
  ]) {
    m.report.mockResolvedValue({ totals: { messages: spend }, meta: { known } });
    expect(await spending('w')).toMatchObject({ warning, paused });
  }
});
