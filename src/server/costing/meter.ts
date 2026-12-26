import { randomUUID } from 'node:crypto';

export type Meter = { workspaceId: string; task: string; messageId?: string };

// Only usage counters, model names and fixed issue codes belong here. Never log
// provider responses, prompts, phone numbers, files or error messages.
export async function saveFact(workspace: string, kind: string, id: string, facts: object, at = new Date()) {
  const { pool } = await import('../db/client');
  await pool.query(
    `insert into automation_costs(workspace_id,kind,event_id,facts,occurred_at)
    values($1,$2,$3,$4,$5) on conflict(workspace_id,kind,event_id)
    do update set facts=excluded.facts, occurred_at=excluded.occurred_at`,
    [workspace, kind, id, facts, at],
  );
}

export function track(
  workspace: string,
  kind: 'model' | 'issue' | 'voice' | 'note',
  facts: object,
  id: string = randomUUID(),
  at?: Date,
) {
  return saveFact(workspace, kind, id, facts, at).catch(() => console.warn('[costing] could not save', kind));
}

export function cliUsage(meter: Meter, model: string, raw: string) {
  const result = JSON.parse(raw);
  const {
    input_tokens: input,
    output_tokens: output,
    cache_read_input_tokens: cached,
    cache_creation_input_tokens: writes,
  } = result.usage ?? {};
  return track(meter.workspaceId, 'model', {
    task: meter.task,
    messageId: meter.messageId,
    model,
    usd: result.total_cost_usd ?? null,
    input,
    output,
    cached,
    writes,
  });
}

type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};
export function haikuUsd(model: string, usage: Usage) {
  if (!/^claude-haiku-5-5(?:-\d{8})?$/.test(model)) return null;
  const { input_tokens: input, output_tokens: output } = usage;
  const reads = usage.cache_read_input_tokens ?? 0;
  const writes = usage.cache_creation_input_tokens ?? 0;
  // Standard API with default 5-minute prompt caching.
  const tier = input + reads + writes > 100000 ? 5 : 1;
  return ((input * 0.1 + output * 0.5 + reads * 0.01 + writes * 0.125) * tier) / 1e6;
}
export async function apiUsage(
  workspace: string | undefined,
  task: string,
  response: { model: string; usage: Usage; id: string },
) {
  if (!workspace || !response.usage) return;
  const { model, usage } = response;
  await track(
    workspace,
    'model',
    {
      task,
      model,
      usd: haikuUsd(model, usage),
      input: usage.input_tokens,
      output: usage.output_tokens,
      cached: usage.cache_read_input_tokens,
      writes: usage.cache_creation_input_tokens,
    },
    response.id,
  );
}
