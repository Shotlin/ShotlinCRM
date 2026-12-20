import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The call brain. Speed matters more than depth: a caller notices any pause over a second, so the
// model is a setting and defaults to the fastest one. Money and custom work go to the founders anyway.
export const CALL_MODEL = () => process.env.CALL_MODEL || 'claude-haiku-5-5';

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

let knowledge: string | null = null;
export function callKnowledge() {
  if (knowledge === null) {
    const dir = path.join(process.cwd(), 'docs', 'ai-brain');
    knowledge = `${readFileSync(path.join(dir, 'call.md'), 'utf8')}\n\n# Business knowledge (shared with the WhatsApp agent)\n\n${readFileSync(path.join(dir, 'agent.md'), 'utf8')}`;
  }
  return knowledge;
}

let founderText: string | null = null;
const founderRules = () => (founderText ??= readFileSync(path.join(process.cwd(), 'docs', 'ai-brain', 'call-founder.md'), 'utf8'));

export const SEND_ITEMS = ['fullmart_demo', 'restaurant_app', 'dealkr_proof', 'pricing_summary', 'website', 'payment_details'] as const;

export const tools: Anthropic.Tool[] = [
  {
    name: 'send_on_whatsapp',
    description: 'Send the caller something on WhatsApp during the call: a demo link, proof of work, or the price summary. Use it instead of reading links aloud.',
    input_schema: {
      type: 'object',
      properties: { item: { type: 'string', enum: [...SEND_ITEMS] } },
      required: ['item'],
      additionalProperties: false,
    },
  },
  {
    name: 'book_call',
    description: 'Book a call or meeting with a founder at an exact time the caller agreed to. Only for serious callers who know their business and start date.',
    input_schema: {
      type: 'object',
      properties: {
        time_text: { type: 'string', description: 'The agreed time in India time, e.g. "Sat 20 Dec 6:00 PM"' },
        time_iso: { type: 'string', description: 'The same time as ISO 8601 with +05:30' },
        brief: { type: 'string', description: 'What they want, in simple English, for the founder' },
      },
      required: ['time_text', 'time_iso', 'brief'],
      additionalProperties: false,
    },
  },
  {
    name: 'ask_founder_price',
    description: 'Ask the founders for a price for custom work or a requested discount. Say the exact price will come on WhatsApp shortly.',
    input_schema: {
      type: 'object',
      properties: { requirement: { type: 'string', description: 'What they want, main features, platforms, timing, budget, in simple English' } },
      required: ['requirement'],
      additionalProperties: false,
    },
  },
  {
    name: 'end_call',
    description: 'End the call after your goodbye line has been said.',
    input_schema: { type: 'object', properties: { reason: { type: 'string' } }, required: ['reason'], additionalProperties: false },
  },
];

// A customer can have their own proposal: read back first, sent only after their spoken yes.
export const customerProposalTools: Anthropic.Tool[] = [
  {
    name: 'prepare_proposal',
    description: 'Get this caller\'s proposal ready. Sends nothing. Returns the modules and price to read back and confirm.',
    input_schema: {
      type: 'object',
      properties: {
        modules: { type: 'string', description: 'Comma separated: grocery, food, shop, services, medical, rides' },
        vendor: { type: 'string', enum: ['single', 'multi', 'unknown'] },
        business: { type: 'string', description: 'Their business in a few English words' },
      },
      required: ['modules', 'vendor', 'business'],
      additionalProperties: false,
    },
  },
  { name: 'send_prepared_proposal', description: 'Send the prepared proposal to the caller on WhatsApp. Only after they answered yes.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
];

// Founder calls only: proposals are read back first and sent only after a spoken yes.
export const proposalTools: Anthropic.Tool[] = [
  {
    name: 'prepare_proposal',
    description: 'Check a proposal before sending. Sends nothing. Returns who it is for and the price, to read back to the founder.',
    input_schema: {
      type: 'object',
      properties: {
        customer: { type: 'string', description: 'Customer name in English letters, and/or the last 4 digits of their number' },
        modules: { type: 'string', description: 'Comma separated: grocery, food, shop, services, medical, rides' },
        vendor: { type: 'string', enum: ['single', 'multi', 'unknown'] },
        business: { type: 'string', description: 'Their business in a few English words, or empty' },
      },
      required: ['customer', 'modules', 'vendor', 'business'],
      additionalProperties: false,
    },
  },
  {
    name: 'send_prepared_proposal',
    description: 'Send the proposal that was just prepared and read back. Call only after the founder answered yes.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

export type ToolCall = { id: string; name: string; input: Record<string, string> };

// One turn: streams sentences out as soon as they are written, then returns any tool calls.
export async function think(opts: {
  context: string;
  messages: Anthropic.MessageParam[];
  onText: (delta: string) => void;
  signal: AbortSignal;
  founder?: boolean;
}): Promise<{ content: Anthropic.ContentBlock[]; toolCalls: ToolCall[]; stopReason: string | null }> {
  const stream = anthropic().messages.stream(
    {
      model: CALL_MODEL(),
      max_tokens: 400,
      // Thinking would add seconds of silence on a live call. The larger models spell "off" differently.
      thinking: CALL_MODEL().includes('haiku') ? { type: 'disabled' } : ({ type: 'between_tools' } as unknown as Anthropic.ThinkingConfigParam),
      output_config: { effort: 'low' },
      system: [
        { type: 'text', text: opts.founder ? founderRules() : callKnowledge(), cache_control: { type: 'ephemeral' } },
        { type: 'text', text: opts.context },
      ],
      tools: opts.founder ? [...proposalTools, ...tools.filter((tool) => tool.name === 'send_on_whatsapp' || tool.name === 'end_call')] : [...customerProposalTools, ...tools],
      messages: opts.messages,
    },
    { signal: opts.signal },
  );
  stream.on('text', (delta) => opts.onText(delta));
  const message = await stream.finalMessage();
  const toolCalls = message.content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
    .map((block) => ({ id: block.id, name: block.name, input: (block.input ?? {}) as Record<string, string> }));
  return { content: message.content, toolCalls, stopReason: message.stop_reason };
}

// After the call: a short brief for the founders and the CRM, in plain English.
export async function summarise(transcript: string, context: string) {
  const response = await anthropic().messages.create({
    model: process.env.CALL_SUMMARY_MODEL || 'claude-haiku-5-5',
    max_tokens: 1200,
    system: 'You write the CRM note after a Shotlin sales call. Return only JSON: {"summary": string (3 to 5 short lines, simple English), "serious": boolean (has a business and wants to start soon), "nextStep": string, "facts": {"business": string, "city": string, "vendorType": string, "modules": string, "budget": string, "startDate": string}}. Use "" for unknown facts. Never invent facts.',
    messages: [{ role: 'user', content: `Context before the call:\n${context}\n\nTranscript:\n${transcript}` }],
  });
  const text = response.content.find((block): block is Anthropic.TextBlock => block.type === 'text')?.text ?? '';
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try {
    return JSON.parse(json) as { summary: string; serious: boolean; nextStep: string; facts: Record<string, string> };
  } catch {
    return { summary: text.slice(0, 600), serious: false, nextStep: '', facts: {} };
  }
}
