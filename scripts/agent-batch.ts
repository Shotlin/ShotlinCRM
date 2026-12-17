// Answers or follows up every chat still inside WhatsApp's 24-hour window.
//   draft: writes the messages to a file and sends nothing.
//   send : sends that file after someone has read it. Each person gets at most one.
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { and, desc, eq, gt } from 'drizzle-orm';
import { db } from '../src/server/db/client';
import { agentRuns, conversations, leads, messages } from '../src/server/db/schema';
import { sendManualMessage } from '../src/server/services/messages/send';
import { askClaude, type Turn } from '../src/server/agent/brain';
import { checkReply } from '../src/server/agent/guard';

const file = `${process.env.AGENT_HOME}/batch.json`;
const editsFile = `${process.env.AGENT_HOME}/edits.json`;
const followUp =
  'The customer has not answered our last message. Write ONE short, friendly follow-up (1 to 3 lines) about what they asked or what we sent, with one easy question. ' +
  'Return an empty reply if they declined, said they will contact us, already agreed a time, only sent an automatic business reply, are not a buyer, or a follow-up would annoy them.';

type Draft = { workspaceId: string; leadId: string; name: string; phone: string; lastId: string; lastInboundId: string; kind: 'reply' | 'follow-up'; reply: string; group: string; handover: boolean; reason: string; cost: number; blocked: string | null; chat: Turn[] };

const since = () => new Date(Date.now() - 23.5 * 3_600_000);

const rowsFor = (leadId: string) =>
  db.select().from(messages).where(eq(messages.leadId, leadId)).orderBy(desc(messages.sentAt), desc(messages.createdAt)).limit(14);

async function draft() {
  const open = await db
    .select({ lead: leads })
    .from(conversations)
    .innerJoin(leads, eq(leads.id, conversations.leadId))
    .where(gt(conversations.lastInboundAt, since()));
  const drafts: Draft[] = [];
  for (const { lead } of open) {
    const skip = lead.tags.includes('agent-off') ? 'our own client, team or active deal'
      : lead.phone.startsWith('+1') ? 'US number'
      : lead.tags.includes('ai:not_buyer') || lead.tags.includes('ai:bot') ? 'not a buyer' : null;
    if (skip) { console.log(`SKIP ${lead.name} (${skip})`); continue; }
    const rows = (await rowsFor(lead.id)).filter((row) => row.state !== 'failed');
    const lastInbound = rows.find((row) => row.direction === 'inbound');
    if (!rows.length || !lastInbound) continue;
    const kind = rows[0].direction === 'inbound' ? 'reply' : 'follow-up';
    const chat: Turn[] = [...rows].reverse().map((row) => ({
      from: row.direction === 'inbound' ? 'customer' : 'shotlin',
      text: (row.kind === 'text' ? row.body : `[${row.kind} you cannot open] ${row.body}`).slice(0, 700),
    }));
    try {
      const answer = await askClaude(lead.name, chat, kind === 'follow-up' ? followUp : undefined);
      drafts.push({ workspaceId: lead.workspaceId, leadId: lead.id, name: lead.name, phone: lead.phone, lastId: rows[0].id, lastInboundId: lastInbound.id, kind, reply: answer.reply, group: answer.group, handover: answer.handover, reason: answer.reason, cost: answer.costUsd ?? 0, blocked: checkReply(answer.reply), chat: chat.slice(-6) });
    } catch (error) {
      console.log(`ERROR ${lead.name}: ${(error as Error).message.slice(0, 160)}`);
    }
  }
  await writeFile(file, JSON.stringify(drafts, null, 1));
  await writeFile(editsFile, '{}');
  for (const [index, d] of drafts.entries()) {
    console.log(`\n### ${index} ${d.name} | ${d.kind} | ${d.group}${d.handover ? ' | founder' : ''}${d.blocked ? ` | BLOCKED ${d.blocked}` : ''}`);
    for (const turn of d.chat) console.log(`  ${turn.from === 'customer' ? 'C' : 'S'}: ${turn.text.replace(/\s+/g, ' ').slice(0, 130)}`);
    console.log(`  >> ${d.reply.replace(/\n+/g, ' / ') || '(nothing)'}`);
  }
  console.log(`\n${drafts.length} drafts, $${drafts.reduce((sum, d) => sum + d.cost, 0).toFixed(3)}`);
}

// drop: draft numbers to leave out. edits.json: draft number to replacement text.
async function send(drop: number[]) {
  const drafts = JSON.parse(await readFile(file, 'utf8')) as Draft[];
  const edits = JSON.parse(await readFile(editsFile, 'utf8')) as Record<string, string>;
  let sent = 0;
  for (const [index, d] of drafts.entries()) {
    const text = (edits[index] ?? d.reply).trim();
    if (drop.includes(index) || !text || checkReply(text)) continue;
    // Nothing goes out if the chat moved on after the draft was written.
    const [latest] = (await rowsFor(d.leadId)).filter((row) => row.state !== 'failed');
    if (latest?.id !== d.lastId) { console.log(`MOVED ON ${d.name}`); continue; }
    try {
      await sendManualMessage({ workspaceId: d.workspaceId, leadId: d.leadId, body: text, clientIdempotencyKey: `agent:batch:${d.lastId}` });
      await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: d.workspaceId, leadId: d.leadId, messageId: d.kind === 'reply' ? d.lastInboundId : `followup:${d.lastId}`, mode: 'batch', status: 'sent', question: d.chat.filter((turn) => turn.from === 'customer').at(-1)?.text ?? '', reply: text, leadGroup: d.group, handover: d.handover, reason: d.reason, costUsd: String(d.cost) }).onConflictDoNothing();
      const [lead] = await db.select({ tags: leads.tags }).from(leads).where(and(eq(leads.id, d.leadId), eq(leads.workspaceId, d.workspaceId)));
      await db.update(leads).set({ tags: [...lead.tags.filter((tag) => !tag.startsWith('ai:')), `ai:${d.group}`, ...(d.handover ? ['ai:handover'] : [])] }).where(eq(leads.id, d.leadId));
      sent += 1;
      console.log(`QUEUED ${index} ${d.name}`);
    } catch (error) {
      console.log(`FAILED ${index} ${d.name}: ${(error as Error).message}`);
    }
  }
  console.log(`${sent} queued`);
}

(async () => {
  if (process.argv[2] === 'send') await send(JSON.parse(process.argv[3] ?? '[]') as number[]);
  else await draft();
  process.exit(0);
})();
