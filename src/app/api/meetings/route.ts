import { and, asc, eq, gte, isNull, or } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { agentMeetings, leads, users } from '@/server/db/schema';
import { verifySameOrigin } from '@/server/http/security';
import { callResultSchema, saveCallResult } from '@/server/services/call-result';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Meetings from today (India) onwards, and older ones from the last three days that have no result yet.
// Also who is asking, so a message carries their name.
export async function GET() {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const meetings = await db
    .select({ leadId: agentMeetings.leadId, at: agentMeetings.at, brief: agentMeetings.brief, name: leads.name, phone: leads.phone, company: leads.company, outcome: agentMeetings.outcome, note: agentMeetings.outcomeNote, proposal: agentMeetings.proposal })
    .from(agentMeetings)
    .innerJoin(leads, eq(leads.id, agentMeetings.leadId))
    .where(and(
      eq(agentMeetings.workspaceId, context.workspaceId),
      or(
        gte(agentMeetings.at, new Date(`${today}T00:00:00+05:30`)),
        and(isNull(agentMeetings.outcome), gte(agentMeetings.at, new Date(Date.now() - 3 * 86_400_000))),
      ),
    ))
    .orderBy(asc(agentMeetings.at))
    .limit(30);
  const [user] = await db.select({ name: users.name }).from(users).where(eq(users.id, context.userId)).limit(1);
  return NextResponse.json({ meetings, founder: user?.name ?? '' }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const parsed = callResultSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the details.' }, { status: 400 });
  try {
    await saveCallResult(context.workspaceId, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[meetings] result not saved', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not save' }, { status: 409 });
  }
}
