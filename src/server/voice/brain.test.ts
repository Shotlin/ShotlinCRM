import { describe, expect, it, vi } from 'vitest';

vi.mock('@anthropic-ai/sdk', () => ({ default: class {} }));
const { toOpenAi } = await import('./brain');

describe('Sarvam message conversion', () => {
  it('keeps a tool result straight after the tool call, then the next customer words', () => {
    const out = toOpenAi('SYSTEM', [
      { role: 'user', content: 'हेलो' },
      { role: 'assistant', content: [{ type: 'text', text: 'जी सर।', citations: null }, { type: 'tool_use', id: 't1', name: 'send_on_whatsapp', input: { item: 'fullmart_demo' } }] as never },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Sent on WhatsApp.' }, { type: 'text', text: 'ठीक है' }] },
    ]);
    expect(out.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'user']);
    expect(out[2].tool_calls?.[0]).toMatchObject({ id: 't1', function: { name: 'send_on_whatsapp', arguments: '{"item":"fullmart_demo"}' } });
    expect(out[3]).toMatchObject({ role: 'tool', tool_call_id: 't1', content: 'Sent on WhatsApp.' });
    expect(out[4].content).toBe('ठीक है');
  });
});

it('does not act on incomplete tool streams or broken arguments', async () => {
  const { think } = await import('./brain');
  vi.stubEnv('CALL_BRAIN', 'sarvam');
  vi.stubEnv('SARVAM_API_KEY', 'test');
  try {
    for (const [finish, args, expected] of [['length', '{}', 0], ['tool_calls', '{', 0], ['tool_calls', '{}', 1]] as const) {
      const delta = { tool_calls: [{ index: 0, id: 'id', function: { name: 'send_prepared_proposal', arguments: args } }] };
      const line = JSON.stringify({ choices: [{ delta, finish_reason: finish }] });
      vi.stubGlobal('fetch', async () => new Response('data: ' + line));
      const result = await think({ context: '', messages: [], onText: vi.fn(), signal: new AbortController().signal });
      expect(result.toolCalls).toHaveLength(expected);
    }
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
});
