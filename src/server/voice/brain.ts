import { apiUsage } from '../costing/meter';
import Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { TokenUsage, VoiceUsage } from './usage';
import { inboundQuestion, intro, notice, practiceQuestion } from './voice-cache';
import { directTopic, factTopics, lookupCallFact } from './call-facts';

// Claude handles calls when configured or when Sarvam fails before the first word.
export const CALL_MODEL = () => process.env.CALL_MODEL || 'claude-sonnet-5-5';

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

let knowledge: string | null = null;
export function callKnowledge() {
  if (knowledge === null) {
    const dir = path.join(process.cwd(), 'docs', 'ai-brain');
    // The call playbook carries its own business facts; the WhatsApp chat rules do not belong on a call.
    knowledge = readFileSync(path.join(dir, 'call.md'), 'utf8');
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
    description: 'Ask the founders for a price for custom work. Say the exact price will come on WhatsApp shortly.',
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
    name: 'lookup_call_facts',
    description: 'Get a short verified spoken answer. Use for hosting, server budgets, daily order or user capacity, publishing fees and accounts, outside charges, otp_options for both methods, otp for WhatsApp only, sms for SMS or DLT only, client count, demo history, delivery timing, design, Ola Maps, standalone website estimates, POS, vendor app, support and business growth. No side effects.',
    input_schema: {
      type: 'object', properties: { topic: { type: 'string', enum: factTopics } },
      required: ['topic'], additionalProperties: false,
    },
  },
  {
    name: 'request_agreement_documents',
    description: 'When this customer explicitly requests an agreement, ask them to share business documents in WhatsApp. Never request address on the call. Never use for a proposal.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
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
  { name: 'send_prepared_proposal', description: 'Send the prepared proposal to the caller on WhatsApp. Only after a completed readback and an explicit send instruction.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
];

// Founder calls only: proposals are read back first and sent only after a spoken yes.
export const proposalTools: Anthropic.Tool[] = [
  {
    name: 'prepare_proposal',
    description: 'Check a proposal before sending. Sends nothing. Returns who it is for and the price, to read back to the founder.',
    input_schema: {
      type: 'object',
      properties: {
        customer: { type: 'string', description: 'Customer name in English letters, or their number' },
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
    description: 'Send the proposal that was just prepared and read back. Call only after a completed readback and an explicit send instruction.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'call_customer',
    description: 'Have the AI phone a customer on WhatsApp. If they have not allowed calls, this sends the call request and the AI calls the moment they tap Allow. Use whenever the founder says to call someone or send them a call request.',
    input_schema: {
      type: 'object',
      properties: {
        customer: { type: 'string', description: 'Customer name in English letters, or their number' },
        purpose: { type: 'string', description: 'What the call is for, in simple English, e.g. "understand the requirement and offer the proposal"' },
      },
      required: ['customer', 'purpose'],
      additionalProperties: false,
    },
  },
  {
    name: 'message_customer',
    description: 'Send a customer a WhatsApp message that does what the founder asked: ask for missing details (single or multi vendor, modules, city), follow up, or get a proposal going. The agent keeps following it in that chat.',
    input_schema: {
      type: 'object',
      properties: {
        customer: { type: 'string', description: 'Customer name in English letters, or their number' },
        instruction: { type: 'string', description: 'What to tell or ask them, in simple English' },
      },
      required: ['customer', 'instruction'],
      additionalProperties: false,
    },
  },
];

export type ToolCall = { id: string; name: string; input: Record<string, string> };

type ThinkOpts = {
  context: string;
  messages: Anthropic.MessageParam[];
  onText: (delta: string) => void;
  signal: AbortSignal;
  founder?: boolean;
  qualityTest?: boolean;
  demoSent?: boolean;
  usage?: VoiceUsage;
  workspaceId?: string;
};
type Thought = { content: Anthropic.ContentBlock[]; toolCalls: ToolCall[]; stopReason: string | null };

// The call keeps its history in Anthropic's shape; Sarvam speaks the OpenAI shape. Converted both ways here.
type OpenAiMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content?: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]; tool_call_id?: string };
export function toOpenAi(system: string, messages: Anthropic.MessageParam[]): OpenAiMessage[] {
  const out: OpenAiMessage[] = [{ role: 'system', content: system }];
  for (const message of messages) {
    if (typeof message.content === 'string') { out.push({ role: message.role, content: message.content }); continue; }
    if (message.role === 'assistant') {
      const text = message.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
      const calls = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      out.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } })) } : {}) });
      continue;
    }
    // Tool results must come straight after the assistant turn that asked for them.
    for (const block of message.content) if (block.type === 'tool_result') out.push({ role: 'tool', tool_call_id: block.tool_use_id, content: typeof block.content === 'string' ? block.content : JSON.stringify(block.content) });
    const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');
    if (text.trim()) out.push({ role: 'user', content: text });
  }
  return out;
}

// Arjun's brain on Sarvam's chat model: about a quarter of a second for a whole reply, with tool calls.
async function thinkSarvam(opts: ThinkOpts, system: string, toolList: Anthropic.Tool[]): Promise<Thought> {
  if (opts.usage) opts.usage.chatRequests++;
  const response = await fetch('https://api.sarvam.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'api-subscription-key': process.env.SARVAM_API_KEY ?? '', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.CALL_SARVAM_MODEL || 'sarvam-105b-conversations',
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: 320,
      temperature: Number(process.env.CALL_TEMPERATURE ?? 0.5),
      messages: toOpenAi(system, opts.messages),
      tools: toolList.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.input_schema } })),
      tool_choice: 'auto',
    }),
    signal: AbortSignal.any([opts.signal, AbortSignal.timeout(10_000)]),
  });
  if (!response.ok || !response.body) throw new Error(`Sarvam brain failed (${response.status}): ${(await response.text()).slice(0, 160)}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let text = '';
  let finish: string | null = null;
  const calls = new Map<number, { id: string; name: string; args: string }>();
  for (;;) {
    const { done, value } = await reader.read();
    pending += decoder.decode(value, { stream: !done });
    if (done) pending += '\n';
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      let chunk: { usage?: TokenUsage; choices?: { delta?: { content?: string; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[] };
      try { chunk = JSON.parse(line.slice(5)); } catch { continue; }
      if (chunk.usage) opts.usage?.tokens(chunk.usage);
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.delta?.content) { text += choice.delta.content; opts.onText(choice.delta.content); }
      for (const call of choice.delta?.tool_calls ?? []) {
        const slot = calls.get(call.index ?? 0) ?? { id: '', name: '', args: '' };
        if (call.id) slot.id = call.id;
        if (call.function?.name) slot.name += call.function.name;
        if (call.function?.arguments) slot.args += call.function.arguments;
        calls.set(call.index ?? 0, slot);
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
    if (done) break;
  }
  // A truncated stream must never turn a partial tool request into an action.
  const toolCalls: ToolCall[] = [...calls.values()].filter((call) => call.name && finish === 'tool_calls').flatMap((call) => {
    let input: Record<string, string> = {};
    try { input = JSON.parse(call.args || '{}'); } catch { return []; }
    if (!input || Array.isArray(input) || typeof input !== 'object') return [];
    return { id: call.id || `call-${randomUUID()}`, name: call.name, input };
  });
  const content = [
    ...(text.trim() ? [{ type: 'text' as const, text, citations: null }] : []),
    ...toolCalls.map((call) => ({ type: 'tool_use' as const, id: call.id, name: call.name, input: call.input })),
  ] as unknown as Anthropic.ContentBlock[];
  return { content, toolCalls, stopReason: toolCalls.length ? 'tool_use' : finish === 'length' ? 'max_tokens' : 'end_turn' };
}

// What the earlier turns of this call already said must never be said again.
const REPEAT_RULE = '\n\n# Right now\nDo not repeat a greeting or recording notice already spoken. Read the whole conversation so far: do not repeat any sentence or question you already said or asked, unless they request a repeat. Skip details they already supplied. Say the next new thing only, in one or two short sentences.';

// One turn: streams sentences out as soon as they are written, then returns any tool calls.
export async function think(opts: ThinkOpts): Promise<Thought> {
  const currentTurn = opts.messages.at(-1)?.content;
  const userText = (content?: Anthropic.MessageParam['content']) => typeof content === 'string' ? content :
    content?.flatMap((part) => part.type === 'text' ? [part.text] : []).join(' ') ?? '';
  const question = userText(currentTurn);
  if (!opts.founder && question && !(Array.isArray(currentTurn) && currentTurn.some((part) => part.type === 'tool_result'))) {
    const previous = opts.messages.slice(0, -1).reverse().find((m) => m.role === 'user');
    const parts = question.split(/[?？।]+|\s+(?:and|और|aur)\s+/i).map((part) => part.trim()).filter(Boolean);
    const topics = parts.map((part, i) => directTopic(part, i ? parts[i - 1] : userText(previous?.content)));
    if (parts.length && parts.length <= 5 && topics.every((topic): topic is NonNullable<typeof topic> => !!topic)) {
      const line = [...new Set(topics)].map((topic) => lookupCallFact(topic, question, opts.demoSent, opts.qualityTest)).join(' ');
      opts.signal.throwIfAborted();
      opts.onText(line);
      return { content: [{ type: 'text', text: line, citations: null }], stopReason: 'end_turn', toolCalls: [] };
    }
  }
  const opening = opts.messages.length === 1 && Array.isArray(currentTurn) && currentTurn.some((b) => b.type === 'text' && b.text.startsWith('['));
  if (opening && !opts.founder && !question.includes('They just said:')) {
    const ask = question.startsWith('[You called them') ? 'आपकी enquiry के बारे में अभी बात करना ठीक रहेगा?' : inboundQuestion;
    const text = opts.qualityTest ? [intro, practiceQuestion].join(' ') : [intro, notice, ask].join(' ');
    opts.signal.throwIfAborted();
    opts.onText(text);
    return { content: [{ type: 'text', text, citations: null }], stopReason: 'end_turn', toolCalls: [] };
  }
  const focus = opening
    ? opts.founder ? 'Give a short greeting.' : 'Start with नमस्ते, मैं Shotlin का कॉलिंग मेंबर अर्जुन बोल रहा हूँ। Then one question. No pitch.'
    : 'Answer the latest words immediately. For Shotlin plan prices give only the relevant price and GST. For provider costs use lookup_call_facts. Respect later start dates, never negotiate. Skip repeated greetings and pitches. Once the business and scope are clear, ask once when they want to start and offer a proposal if relevant. On deferral respect their timeframe. A time to decide is not a callback request. Ask for a specific meeting time only if they want a call. Never ask for an address on the phone.';
  const instructions = `${opts.context}${opts.messages.length > 2 ? REPEAT_RULE : ''}\n\nLive turn: ${focus} Give one direct answer, usually 8 to 16 spoken words. Omit routine follow-up questions and repeated explanations. For multiple questions give one sentence per question. Only a required readback may be longer. Never run through the sales guide in one turn.${opts.qualityTest ? ' This is an unrecorded practice call. Do not mention recording. No messages, bookings or sales actions.' : ''}`;
  const system = `${opts.founder ? founderRules() : callKnowledge()}\n\n${instructions}`;
  // Answer a pure read-only lookup directly. Re-generating a verified answer
  // adds latency and can change a fee or turn a planning target into a promise.
  const resolveFacts = (response: Thought) => {
    if (opts.founder || !question || response.content.some((c) => c.type === 'text' && c.text.trim()) ||
        !response.toolCalls.length || response.toolCalls.some((c) => c.name !== 'lookup_call_facts')) return response;
    const topics = new Set(response.toolCalls.map((c) => c.input.topic));
    if (topics.has('clients')) topics.delete('portfolio');
    const lines = [...topics].map((topic) => lookupCallFact(topic, question, opts.demoSent, opts.qualityTest));
    if (lines.some((line) => !line)) return response;
    const text = lines.join(' ');
    opts.onText(text);
    return { content: [{ type: 'text' as const, text, citations: null }], toolCalls: [], stopReason: 'end_turn' };
  };
  const toolList = opts.qualityTest ? [...customerProposalTools, ...tools].filter((tool) => tool.name === 'end_call' || tool.name === 'lookup_call_facts') : opts.founder ? [...proposalTools, ...tools.filter((tool) => tool.name === 'send_on_whatsapp' || tool.name === 'end_call')] : [...customerProposalTools, ...tools];
  if ((process.env.CALL_BRAIN ?? 'sarvam') === 'sarvam' && process.env.SARVAM_API_KEY) {
    let spoke = false;
    try {
      return resolveFacts(await thinkSarvam({ ...opts, onText: (delta) => { spoke = true; opts.onText(delta); } }, system, toolList));
    } catch (error) {
      // A hung-up turn is not a failure. Anything else before a word was said: Claude answers instead.
      if (opts.signal.aborted || spoke) throw error;
      console.warn('[voice] Sarvam brain failed, Claude answers', error instanceof Error ? error.message : error);
    }
  }
  return resolveFacts(await thinkClaude({ ...opts, context: instructions }, toolList));
}

// The backup brain: Claude, the same turn as before.
async function thinkClaude(opts: ThinkOpts, toolList: Anthropic.Tool[]): Promise<Thought> {
  if (opts.usage) opts.usage.claudeRequests++;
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
      tools: toolList,
      messages: opts.messages,
    },
    { signal: opts.signal, timeout: 12_000, maxRetries: 0 },
  );
  stream.on('text', (delta) => opts.onText(delta));
  const message = await stream.finalMessage();
  void apiUsage(opts.workspaceId, 'Voice fallback', message);
  const toolCalls = message.content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
    .map((block) => ({ id: block.id, name: block.name, input: (block.input ?? {}) as Record<string, string> }));
  return { content: message.content, toolCalls, stopReason: message.stop_reason };
}

// After the call: a short brief for the founders and the CRM, in plain English.
export async function summarise(transcript: string, context: string, workspaceId?: string) {
  const response = await anthropic().messages.create({
    model: process.env.CALL_SUMMARY_MODEL || 'claude-haiku-5-5',
    max_tokens: 1200,
    system: 'You write the CRM note after a Shotlin sales call, for the sales team. Return only JSON: {"summary": string (3 to 5 short lines, simple English: their business, what they want, what was agreed or what holds them back), "serious": boolean (has a business and wants to start soon), "nextStep": string (the next sales step Shotlin takes, such as sending the agreement or calling back at a fixed time; never say a human or founder should take over), "facts": {"business": string, "city": string, "vendorType": string, "modules": string, "budget": string, "startDate": string}}. Use "" for unknown facts. Never invent facts. A line marked [interrupted] is incomplete. A request or draft alone is never proof of sending, agreement or payment.',
    messages: [{ role: 'user', content: `Context before the call:\n${context}\n\nTranscript:\n${transcript}` }],
  });
  await apiUsage(workspaceId, 'Call summary', response);
  const text = response.content.find((block): block is Anthropic.TextBlock => block.type === 'text')?.text ?? '';
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try {
    return JSON.parse(json) as { summary: string; serious: boolean; nextStep: string; facts: Record<string, string> };
  } catch {
    return { summary: text.slice(0, 600), serious: false, nextStep: '', facts: {} };
  }
}
