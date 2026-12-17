import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings } from '../db/schema';

// One upcoming meeting per lead; a new time replaces the old one and is reminded again.
export async function saveMeeting(workspaceId: string, leadId: string, at: Date, brief: string) {
  const [existing] = await db.select().from(agentMeetings).where(eq(agentMeetings.leadId, leadId)).limit(1);
  if (existing && existing.at.getTime() === at.getTime()) return;
  // A time from before a finished call is that same old call, not a new booking.
  if (existing?.outcome === 'talked' && existing.outcomeAt && at <= existing.outcomeAt) return;
  await db
    .insert(agentMeetings)
    .values({ leadId, workspaceId, at, brief, remindedAt: null })
    .onConflictDoUpdate({ target: agentMeetings.leadId, set: { at, brief: brief || existing?.brief || '', remindedAt: null, outcome: null, outcomeNote: '', outcomeAt: null, proposal: null } });
}
