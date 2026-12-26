import { pool } from '../db/client';
import type { VoiceUsage } from '../voice/usage';
import { dateKey, day, midnight, type Feed } from './providers';

type Voice = Omit<ReturnType<VoiceUsage['estimate']>, 'tokens' | 'estimate'> & {
  voiceToAudioMsMedian?: number;
  inGapsOver100ms?: number;
};
type Model = {
  task: string;
  model: string;
  usd: number | null;
  input?: number;
  output?: number;
  cached?: number;
  writes?: number;
};
type Review = { from: string; to: string; summary: string; actions: string };
type Issue = { code: string; count: number; last: string };
export type Period = 'today' | '7d' | '30d' | 'month';
export function windowFor(period: Period, now: number) {
  const days = period === 'month' ? Number(dateKey(now).slice(-2)) : period === 'today' ? 1 : period === '7d' ? 7 : 30;
  return { days, start: midnight(now) - (days - 1) * day };
}

export function measuredRates(voices: Voice[]) {
  const complete = voices.filter((v) => v.estimatedInr != null && v.seconds > 0 && v.route !== 'other');
  const seconds = complete.reduce((n, v) => n + v.seconds, 0);
  const total = complete.reduce((n, v) => n + v.estimatedInr!, 0);
  return {
    count: complete.length,
    seconds,
    total,
    minute: seconds ? (total * 60) / seconds : null,
    call: complete.length ? total / complete.length : null,
  };
}
type Message = { category: string; volume: number; free: number; cost: number };
export function messagesByCategory(feed: Feed | undefined, start: number, end: number, rate: number | null) {
  const categories = new Map<string, Message>();
  for (const category of ['MARKETING', 'UTILITY', 'SERVICE', 'AUTHENTICATION'])
    categories.set(category, { category, volume: 0, free: 0, cost: 0 });
  const factor = feed?.currency === 'USD' ? rate : 1;
  for (const p of feed?.points ?? []) {
    if (p.start * 1000 < start || p.start * 1000 >= end) continue;
    const category = p.pricing_category || 'OTHER';
    const row = categories.get(category) ?? { category, volume: 0, free: 0, cost: 0 };
    row.volume += p.volume ?? 0;
    if (p.pricing_type?.startsWith('FREE_')) row.free += p.volume ?? 0;
    row.cost += p.cost * (factor ?? 0);
    categories.set(category, row);
  }
  return { known: Boolean(feed && factor), rows: [...categories.values()] };
}

// Use the actual free and billed buckets. Other exemptions and late deliveries
// mean that subtracting 1,000 from volume does not reproduce Meta's charges.
export function serviceBreakdown(feed: Feed | undefined, start: number, now: number, rate: number | null) {
  const month = windowFor('month', now).start;
  let firstPaid: number | null = null;
  let monthFree = 0;
  let monthPaid = 0;
  const markets = new Map<string, { country: string; free: number; paid: number; cost: number }>();
  const factor = feed?.currency === 'USD' ? rate : 1;
  if (!feed || !factor) return null;
  for (const p of feed.points) {
    const at = p.start * 1000;
    if (p.pricing_category !== 'SERVICE' || at >= now || !p.volume) continue;
    const free = p.pricing_type?.startsWith('FREE_');
    if (at >= month) {
      if (free) monthFree += p.volume;
      else {
        monthPaid += p.volume;
        firstPaid = Math.min(firstPaid ?? at, at);
      }
    }
    if (at < start) continue;
    const country = p.country && /^[A-Z]{2}$/.test(p.country) ? p.country : 'Unknown';
    const row = markets.get(country) ?? { country, free: 0, paid: 0, cost: 0 };
    row[free ? 'free' : 'paid'] += p.volume;
    row.cost += p.cost * factor;
    markets.set(country, row);
  }
  return {
    firstPaid: firstPaid == null ? null : dateKey(firstPaid),
    monthFree,
    monthPaid,
    markets: [...markets.values()].sort((a, b) => b.cost - a.cost || b.free - a.free),
  };
}

export async function report(workspace: string, period: Period, now = Date.now()) {
  const { start, days } = windowFor(period, now);
  const values = [workspace, new Date(start), new Date(now)];
  const query = (text: string) => pool.query(text, values).then((r) => r.rows);
  const [feeds, events, legacy, expenses, stats, failures, history] = await Promise.all([
    pool
      .query("select event_id,facts,occurred_at from automation_costs where workspace_id=$1 and kind='feed'", [
        workspace,
      ])
      .then((r) => r.rows),
    query(`select kind,facts,occurred_at from automation_costs where workspace_id=$1 and occurred_at >= $2 and occurred_at < $3
      and kind in ('voice','note','model','issue','warm') order by occurred_at desc`),
    query(`select created_at,source,cost_usd from agent_runs a where workspace_id=$1 and created_at >= $2 and created_at < $3
      and cost_usd>0 and source<>'cache' and not exists (select 1 from automation_costs c where c.workspace_id=a.workspace_id
      and c.kind='model' and c.facts->>'messageId'=a.message_id)`),
    query(`select spent_at,amount_minor from expenses where workspace_id=$1 and spent_at >= $2 and spent_at < $3
      and category='hosting' and lower(title) like '[server] %'`),
    query(`select
      (select count(*)::int from whatsapp_calls where workspace_id=$1 and started_at >= $2 and started_at < $3 and duration_seconds>0 and status='completed') as connected,
      (select count(*)::int from messages where workspace_id=$1 and sent_at >= $2 and sent_at < $3 and direction='outbound' and state in ('sent','delivered','read')) as sent,
      (select count(*)::int from messages where workspace_id=$1 and sent_at >= $2 and sent_at < $3 and direction='inbound') as received,
      (select count(*)::int from agent_runs where workspace_id=$1 and created_at >= $2 and created_at < $3 and source='cache') as cached,
      (select count(*)::int from agent_runs where workspace_id=$1 and created_at >= $2 and created_at < $3 and source='ready') as rules,
      (select count(*)::int from owner_updates where workspace_id=$1 and batch_key is null) as waiting,
      (select count(*)::int from owner_updates where workspace_id=$1 and created_at >= $2 and created_at < $3) as updates,
      (select count(*)::int from messages where workspace_id=$1 and sent_at >= $2 and sent_at < $3
        and client_idempotency_key like 'agent:notice:%' and state in ('sent','read','delivered')) as notices,
      (select count(*)::int from messages where workspace_id=$1 and sent_at >= $2 and sent_at < $3
        and wa_template->>'name' in ('shotlin_lead_alert','shotlin_crm_updates_v1') and state in ('delivered','read')) as owner_templates,
      (select count(*)::int from messages where workspace_id=$1 and sent_at >= $2 and sent_at < $3
        and client_idempotency_key like 'agent:reminder:%' and state in ('delivered','read')) as reminders,
      (select count(*)::int from ai_analysis_runs where workspace_id=$1 and created_at >= $2 and created_at < $3 and input_tokens+output_tokens>0) as unpriced`),
    query(`select 'AI analysis · '||case when error_code ~ '^(provider_http_[0-9]{3}|analysis_failed|invalid_json|invalid_output)$' then error_code else 'failed' end as code,
      count(*)::int as count,max(created_at) as last from ai_analysis_runs where workspace_id=$1 and created_at >= $2 and created_at < $3 and state='failed' group by 1
      union all select 'WhatsApp delivery failed',count(*)::int,max(sent_at) from messages where workspace_id=$1 and sent_at >= $2 and sent_at < $3 and state='failed' and direction='outbound' having count(*)>0
      union all select 'Agent fallback',count(*)::int,max(created_at) from agent_runs where workspace_id=$1 and created_at >= $2 and created_at < $3 and source='ai:none' having count(*)>0`),
    pool
      .query(
        "select facts from automation_costs where workspace_id=$1 and kind='review' order by occurred_at desc limit 12",
        [workspace],
      )
      .then((r) => r.rows.map((x) => x.facts as Review)),
  ]);
  const feed = (id: string) => feeds.find((f) => f.event_id === id);
  const fx = feed('fx')?.facts as { rate: number; date: string } | undefined;
  const rate = fx?.rate ?? null;
  const pricing = feed('pricing_analytics');
  const line = feed('call_analytics');
  const daily = Array.from({ length: days }, (_, i) => ({
    date: dateKey(start + i * day),
    messages: 0,
    line: 0,
    sarvam: 0,
    claude: 0,
    server: 0,
  }));
  const bucket = (t: number) => daily[Math.floor((t - start) / day)];
  const categories = messagesByCategory(pricing?.facts, start, now, rate);
  let lineCalls = 0,
    lineSeconds = 0;
  for (const [key, source] of [
    ['messages', pricing],
    ['line', line],
  ] as const) {
    const data: Feed | undefined = source?.facts;
    for (const p of data?.points ?? []) {
      const row = bucket(p.start * 1000);
      if (!row || p.start * 1000 >= now) continue;
      row[key] += p.cost * (data?.currency === 'USD' ? (rate ?? 0) : 1);
      if (key === 'line') {
        lineCalls += p.count ?? 0;
        lineSeconds += (p.count ?? 0) * (p.average_duration ?? 0);
      }
    }
  }
  for (const e of expenses) bucket(+e.spent_at).server += Number(e.amount_minor) / 100;
  const models = new Map<
    string,
    {
      name: string;
      requests: number;
      usd: number;
      unknown: number;
      input: number;
      output: number;
      cached: number;
      writes: number;
    }
  >();
  function model(t: number, m: Model) {
    const name = m.model + ' · ' + m.task;
    const row = models.get(name) ?? {
      name,
      requests: 0,
      usd: 0,
      unknown: 0,
      input: 0,
      output: 0,
      cached: 0,
      writes: 0,
    };
    row.requests++;
    row.usd += m.usd ?? 0;
    if (m.usd == null) row.unknown++;
    row.input += m.input ?? 0;
    row.output += m.output ?? 0;
    row.cached += m.cached ?? 0;
    row.writes += m.writes ?? 0;
    models.set(name, row);
    bucket(t).claude += (m.usd ?? 0) * (rate ?? 0);
  }
  for (const e of legacy)
    model(+e.created_at, {
      task: e.source === 'followup' ? 'Follow-up' : 'Reply',
      model: e.source === 'followup' ? 'sonnet' : e.source.replace('ai:', '').replace(/^ai$/, 'Claude'),
      usd: Number(e.cost_usd),
    });
  const issues = new Map<string, Issue>();
  function issue(code: string, at: Date, count = 1) {
    const row = issues.get(code);
    issues.set(code, {
      code,
      count: (row?.count ?? 0) + count,
      last: new Date(Math.max(+at, Date.parse(row?.last ?? '1970-01-01'))).toISOString(),
    });
  }
  for (const f of failures) issue(f.code, f.last, f.count);
  const warm = { characters: 0, clips: 0, inr: 0, unknown: 0 };
  const notes = { count: 0, seconds: 0, inr: 0, unknown: 0 };
  const voices: Array<Voice & { at: string }> = [];
  for (const e of events) {
    const t: Date = e.occurred_at;
    if (e.kind === 'issue') issue([e.facts.code, e.facts.task].filter(Boolean).join(' · '), t);
    if (e.kind === 'model') model(+t, e.facts);
    if (e.kind === 'warm') {
      warm.characters += e.facts.ttsCharacters;
      warm.clips += e.facts.cacheFills;
      warm.inr += e.facts.ttsInr ?? 0;
      if (e.facts.ttsInr == null) warm.unknown++;
      bucket(+t).sarvam += e.facts.ttsInr ?? 0;
    }
    if (e.kind === 'note') {
      notes.count++;
      notes.seconds += e.facts.seconds ?? 0;
      notes.inr += e.facts.inr ?? 0;
      if (e.facts.inr == null) notes.unknown++;
      bucket(+t).sarvam += e.facts.inr ?? 0;
    }
    if (e.kind === 'voice') {
      const v: Voice = e.facts;
      voices.push({ ...v, at: t.toISOString() });
      // Meta line charges come from call_analytics. Never add them twice.
      bucket(+t).sarvam += (v.sttInr ?? 0) + (v.ttsInr ?? 0) + (v.llmInr ?? 0);
      if (v.cacheErrors) issue('Voice cache error', t, v.cacheErrors);
      if (v.inGapsOver100ms) issue('Audio gaps over 100 ms', t, v.inGapsOver100ms);
    }
  }
  const totals = daily.reduce(
    (a, d) => ({
      messages: a.messages + d.messages,
      line: a.line + d.line,
      server: a.server + d.server,
      sarvam: a.sarvam + d.sarvam,
      claude: a.claude + d.claude,
    }),
    { messages: 0, line: 0, server: 0, sarvam: 0, claude: 0 },
  );
  const volume = categories.rows.reduce((n, r) => n + r.volume, 0);
  const agent = [...models.values()].sort((a, b) => b.usd - a.usd);
  const usd = agent.reduce((n, m) => n + m.usd, 0);
  return {
    period,
    at: new Date(now).toISOString(),
    fx: fx ?? null,
    totals,
    daily,
    total: Object.values(totals).reduce((a, b) => a + b, 0),
    service: serviceBreakdown(pricing?.facts, start, now, rate),
    meta: {
      at: pricing?.occurred_at?.toISOString() as string | undefined,
      lineAt: line?.occurred_at?.toISOString() as string | undefined,
      known: categories.known,
      lineKnown: Boolean(line && (line.facts.currency === 'INR' || rate)),
      lineCalls,
      lineSeconds,
      volume,
      categories: categories.rows,
      unit: categories.known && volume ? totals.messages / volume : null,
    },
    stats: stats[0] as {
      sent: number;
      received: number;
      cached: number;
      rules: number;
      connected: number;
      unpriced: number;
      waiting: number;
      updates: number;
      notices: number;
      owner_templates: number;
      reminders: number;
    },
    warm,
    notes,
    voices,
    rates: measuredRates(voices),
    agent,
    usd,
    legacy: legacy.length,
    history,
    issues: [...issues.values()].sort((a, b) => b.last.localeCompare(a.last)),
    bills: expenses.length,
  };
}
export type CostReport = Awaited<ReturnType<typeof report>>;
