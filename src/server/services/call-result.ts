import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { saveMeeting } from '../agent/save-meeting';
import { db } from '../db/client';
import { agentMeetings, leadNotes, leads } from '../db/schema';
import { publishChange } from '../realtime';

export const callResultSchema = z
  .object({
    leadId: z.string().min(1),
    outcome: z.enum(['talked', 'no_answer', 'later']),
    note: z.string().trim().max(4000).default(''),
    againAt: z.string().datetime({ offset: true }).optional(),
    proposal: z.enum(['', 'wanted', 'sent']).default(''),
  })
  .refine((value) => value.outcome !== 'later' || Boolean(value.againAt), { message: 'Choose when to call again' });

const headline = { talked: 'Call done', no_answer: 'Called, no answer', later: 'Call again later' };

export async function saveCallResult(workspaceId: string, input: z.infer<typeof callResultSchema>) {
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, input.leadId), eq(leads.workspaceId, workspaceId))).limit(1);
  const [meeting] = await db.select().from(agentMeetings).where(and(eq(agentMeetings.leadId, input.leadId), eq(agentMeetings.workspaceId, workspaceId))).limit(1);
  if (!lead || !meeting) throw new Error('Meeting not found');

  // The note is kept on the lead too, so a later booking does not lose it.
  const again = input.againAt ? new Date(input.againAt) : null;
  await db.insert(leadNotes).values({
    id: `call-${randomUUID()}`,
    workspaceId,
    leadId: lead.id,
    body: [`${headline[input.outcome]}${again ? `: ${again.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}` : ''}`, input.note].filter(Boolean).join('\n'),
  });

  // Someone has dealt with them, so they no longer wait under "Needs you".
  const tags = lead.tags.filter((tag) => tag !== 'ai:handover' && tag !== 'ai:ready');
  const status =
    input.proposal === 'sent' && (lead.status === 'new' || lead.status === 'connected') ? 'proposal_sent'
    : input.outcome === 'talked' && lead.status === 'new' ? 'connected'
    : lead.status;
  await db.update(leads).set({ tags, status, lastActivityAt: new Date() }).where(eq(leads.id, lead.id));

  if (again) {
    await saveMeeting(workspaceId, lead.id, again, meeting.brief);
  } else {
    await db.update(agentMeetings).set({ outcome: input.outcome, outcomeNote: input.note, outcomeAt: new Date(), proposal: input.proposal || null }).where(eq(agentMeetings.leadId, lead.id));
  }
  await publishChange(workspaceId, 'lead.updated', lead.id);
}
