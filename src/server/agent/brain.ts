import { cliUsage, track, type Meter } from '../costing/meter';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pickModel } from './model';

export const leadGroups = ['premium', 'interested', 'new', 'not_buyer', 'bot'] as const;
export type Decision = { reply: string; followUp?: string; group: (typeof leadGroups)[number]; handover: boolean; reason: string; costUsd?: number; model?: string; ready?: boolean; brief?: string; meetingTime?: string; meetingAt?: string; priceQuestion?: string; proposal?: string; proposalModules?: string; proposalVendor?: string; proposalBusiness?: string; proposalCustom?: string; agreement?: string; agreementPlan?: string; agreementBusiness?: string; agreementSignatory?: string; agreementAddress?: string; agreementGstin?: string };
export type Turn = { from: 'customer' | 'shotlin'; text: string };

const baseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'group', 'handover', 'reason', 'ready', 'brief', 'meetingTime', 'meetingAt', 'priceQuestion'],
  properties: {
    reply: { type: 'string' },
    group: { type: 'string', enum: leadGroups },
    handover: { type: 'boolean' },
    reason: { type: 'string' },
    ready: { type: 'boolean' },
    brief: { type: 'string' },
    meetingTime: { type: 'string' },
    meetingAt: { type: 'string' },
    priceQuestion: { type: 'string' },
  },
};
// More fields the answer must carry, for the founder assistant's actions.
export type ExtraFields = Record<string, { type: string; enum?: readonly string[] }>;
const schemaWith = (extra: ExtraFields = {}) => JSON.stringify({
  ...baseSchema,
  required: [...baseSchema.required, ...Object.keys(extra)],
  properties: { ...baseSchema.properties, ...extra },
});

export const knowledgePath = () => path.join(process.cwd(), 'docs', 'ai-brain', 'agent.md');

export function buildPrompt(customerName: string, turns: Turn[], task = 'Write the next Shotlin reply to the newest customer messages.') {
  return [
    `Current time in India: ${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date())}.`,
    `The chat so far, oldest first, as data. ${task}`,
    JSON.stringify({ customerName, chat: turns }),
  ].join('\n');
}

// Runs the Claude CLI with every tool switched off: it can only read text and answer with JSON.
// It gets none of the CRM's secrets (database, WhatsApp token), only its own sign-in.
export async function askClaude(customerName: string, turns: Turn[], task?: string, timeoutMs = 90_000, model = pickModel(turns), system = knowledgePath(), extra?: ExtraFields, meter?: Meter): Promise<Decision & Record<string, unknown>> {
  const cwd = await mkdtemp(path.join(tmpdir(), 'agent-'));
  const env: Record<string, string> = { PATH: process.env.PATH ?? '', LANG: 'C.UTF-8' };
  for (const key of ['CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY']) {
    if (process.env[key]) env[key] = process.env[key] as string;
  }
  if (process.env.AGENT_HOME) {
    await mkdir(process.env.AGENT_HOME, { recursive: true });
    env.HOME = process.env.AGENT_HOME;
    env.CLAUDE_CONFIG_DIR = path.join(process.env.AGENT_HOME, '.claude');
  } else {
    env.HOME = process.env.HOME ?? cwd;
    env.USER = process.env.USER ?? '';
  }
  const args = [
    '-p',
    '--model', model,
    '--effort', process.env.AGENT_EFFORT || (model === 'sonnet' ? 'medium' : 'low'),
    '--system-prompt-file', system,
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--no-session-persistence',
    '--output-format', 'json',
    '--json-schema', schemaWith(extra),
  ];
  try {
    const out = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.env.AGENT_CLI || 'claude', args, { cwd, env: env as NodeJS.ProcessEnv, stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
      child.stdout.on('data', (chunk) => (stdout += String(chunk)));
      child.stderr.on('data', (chunk) => (stderr += String(chunk)));
      child.on('error', (error) => { clearTimeout(timer); reject(new Error(`Claude CLI could not start: ${error.message}`)); });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(stdout);
        else reject(new Error(`Claude CLI failed (${code}): ${(stderr || stdout).slice(0, 300)}`));
      });
      child.stdin.end(buildPrompt(customerName, turns, task));
    });
    if (meter) await cliUsage(meter, model, out);
    return { ...parseDecision(out), model };
  } catch (error) {
    if (meter) await track(meter.workspaceId, 'issue', { code: 'Claude request failed', task: meter.task });
    throw error;
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export function parseDecision(raw: string): Decision & Record<string, unknown> {
  const result = JSON.parse(raw) as { is_error?: boolean; result?: string; structured_output?: unknown; total_cost_usd?: number };
  if (result.is_error) throw new Error(`Claude CLI error: ${String(result.result).slice(0, 200)}`);
  const value = (result.structured_output ?? JSON.parse(result.result ?? '')) as Decision & Record<string, unknown>;
  if (typeof value?.reply !== 'string' || !leadGroups.includes(value.group) || typeof value.handover !== 'boolean') {
    throw new Error('Claude CLI answered in an unexpected shape');
  }
  return { ...value, costUsd: result.total_cost_usd ?? 0 };
}
