import path from 'node:path';
import type Redis from 'ioredis';
import { pool } from '../db/client';
import { askClaude } from '../agent/brain';
import { dateKey, day, midnight, syncProviders } from './providers';
import { report } from './report';
import { saveFact, track } from './meter';

export function weekEnd(now: number) {
  // Sunday 00:00 IST, exclusive. Backfill the latest completed week on startup.
  const today = midnight(now);
  return today - new Date(dateKey(today)).getUTCDay() * day;
}

export async function review(workspace: string, now = Date.now()) {
  const end = weekEnd(now);
  const from = dateKey(end - 7 * day),
    to = dateKey(end - day);
  const exists = await pool.query(
    "select 1 from automation_costs where workspace_id=$1 and kind='review' and event_id=$2",
    [workspace, to],
  );
  if (exists.rowCount) return;
  const r = await report(workspace, '7d', end - 1);
  if (!r.meta.known || !r.meta.lineKnown || !r.fx) return;
  const facts = {
    from,
    to,
    knownINR: {
      ...r.totals,
      server: r.bills ? r.totals.server : null,
      sarvam: r.voices.length + r.notes.count + r.warm.characters ? r.totals.sarvam : null,
    },
    fx: r.fx,
    reportedClaudeUsd: r.usd,
    models: r.agent,
    crm: r.stats,
    meta: r.meta.categories,
    serverBills: r.bills,
    runsWithoutTokenHistory: r.legacy,
    warm: r.warm,
    voiceNotes: r.notes,
    voiceRatesINR: r.rates,
    cacheHits: r.voices.reduce((n, v) => n + (v.cacheHits || 0), 0),
    issues: r.issues,
  };
  const answer = await askClaude(
    'Internal report',
    [],
    JSON.stringify(facts),
    120000,
    'sonnet',
    path.join(process.cwd(), 'docs/ai-brain/costing.md'),
    undefined,
    { workspaceId: workspace, task: 'Weekly review' },
  );
  if (!answer.reply.trim() || !answer.brief?.trim()) throw Error('Empty review');
  await saveFact(workspace, 'review', to, {
    from,
    to,
    summary: answer.reply.slice(0, 1200),
    actions: answer.brief.slice(0, 1600),
  });
}

export async function syncCosts(redis: Redis) {
  if (!(await redis.set('shotlin:costs:sync', '1', 'EX', 240, 'NX'))) return;
  const workspace = await syncProviders();
  if (!workspace) return;
  // Limit retries on failures and prevent concurrent workers from paying twice.
  if (!(await redis.set('shotlin:costs:review:' + workspace, '1', 'EX', 3600, 'NX'))) return;
  await review(workspace).catch(() => track(workspace, 'issue', { code: 'Weekly Sonnet review failed' }));
}
