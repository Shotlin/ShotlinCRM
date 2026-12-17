import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { redisConnection } from '../queues';
import { knowledgePath, type Decision, type Turn } from './brain';

const WEEK = 7 * 24 * 3_600;

// "Price kya hai??" and "price kya hai" are the same question.
export function normalizeQuestion(text: string) {
  const plain = text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}₹]+/gu, ' ').trim();
  return /^(hi+|hii+|hello+|hey+|hlo+|hy+)( sir)?$/.test(plain) ? 'hello' : plain;
}

// Only a first message can share an answer: later replies depend on what was said before.
export function cacheableQuestion(turns: Turn[]) {
  if (turns.length !== 1 || turns[0].from !== 'customer') return null;
  const question = normalizeQuestion(turns[0].text);
  return question && !question.startsWith('voice note') ? question : null;
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);

// A change to the knowledge file starts a new cache, so old prices are never repeated.
const keyFor = async (question: string) => `shotlin:agent:answer:${hash(await readFile(knowledgePath(), 'utf8'))}:${hash(question)}`;

export async function cachedAnswer(question: string): Promise<Decision | null> {
  const raw = await redisConnection().get(await keyFor(question));
  return raw ? (JSON.parse(raw) as Decision) : null;
}

export async function rememberAnswer(question: string, decision: Decision) {
  const { reply, group, handover, reason } = decision;
  await redisConnection().set(await keyFor(question), JSON.stringify({ reply, group, handover, reason }), 'EX', WEEK);
}
