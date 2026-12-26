import {profile} from './sales-store';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings } from '../db/schema';
import { prepareMeetingCall } from './founder-actions';

// One upcoming meeting per lead; a new time replaces the old one and is reminded again.
export async function saveMeeting(workspaceId: string, leadId: string, at: Date, brief: string) {
  if (brief.startsWith('[Founder]') && !(await profile(workspaceId,leadId))?.approved_at) throw new Error('Owner approval required');
  const [existing] = await db.select().from(agentMeetings).where(eq(agentMeetings.leadId, leadId)).limit(1);
  if (existing && existing.at.getTime() === at.getTime()) return;
  // A time from before a finished call is that same old call, not a new booking.
  if (existing?.outcome === 'talked' && existing.outcomeAt && at <= existing.outcomeAt) return;
  await db
    .insert(agentMeetings)
    .values({ leadId, workspaceId, at, brief, remindedAt: null })
    .onConflictDoUpdate({ target: agentMeetings.leadId, set: { at, brief: brief || existing?.brief || '', remindedAt: null, outcome: null, outcomeNote: '', outcomeAt: null, proposal: null } });
  // The call request goes now, so the AI can call at the meeting time.
  if (!brief.startsWith('[Founder]')) void prepareMeetingCall(workspaceId, leadId, at).catch((error) => console.warn('[agent] meeting call request failed', error instanceof Error ? error.message : error));
}
