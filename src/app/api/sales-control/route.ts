import { adminPhones } from '@/server/agent/alert';
import type { NextRequest } from 'next/server';
import { verifySameOrigin } from '@/server/http/security';
import { getAuthContext } from '@/server/auth/config';
import { pool } from '@/server/db/client';
import { spending } from '@/server/agent/sales-store';
import { score, eligible, catalog } from '@/server/agent/qualification';
import { suppressed, restrictedPhone } from '@/server/agent/restrictions';
import { validGstin } from '@/server/agreements/document-ocr';
import { z } from 'zod';

const fail = (error: string, status = 400) => Response.json({ error }, { status });
export async function GET(request: Request) {
  const auth = await getAuthContext();
  if (auth?.role !== 'owner') return fail('Owner access required', 403);
  const ws = auth.workspaceId;
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const [limits, leads, stats, countries] = await Promise.all([
    spending(ws, true),
    pool.query(
      `
 select l.id,l.name,l.company,l.tags,l.phone,l.status,l.follow_up_at,l.client_id,p.facts,(select left(summary,600) from contact_briefs where workspace_id=l.workspace_id and lead_id=l.id) as previous_summary,
 (select left(body,350) from messages where workspace_id=l.workspace_id and lead_id=l.id and direction='inbound' and kind='text' and length(body)>20 order by sent_at desc limit 1) as customer_note,p.checked_at,p.approved_at,p.arjun_at,p.consent_at,
 (select left(split_part(body,'Transcript:',1),500) from lead_notes where workspace_id=l.workspace_id and lead_id=l.id and id like 'voice-%' order by created_at desc limit 1) as call_note,
 (select coalesce(sum(cost_usd),0) from agent_runs where workspace_id=l.workspace_id and lead_id=l.id) as model_usd,
 (select count(*) from messages m where m.lead_id=l.id and m.direction='inbound' and m.kind in ('document','image')) as uploads,
 (select at from agent_meetings where lead_id=l.id and outcome is null) as meeting
 from leads l left join sales_profiles p on p.lead_id=l.id and p.workspace_id=l.workspace_id
 where l.workspace_id=$1 and l.phone<>all($3::text[]) and ($2='' or concat_ws(' ',l.name,l.company,l.phone,l.tags::text,p.facts::text) ilike '%'||$2||'%')
 order by (p.facts->>'founderReason' is not null and p.approved_at is null) desc, l.last_activity_at desc nulls last limit 100`,
      [ws, q, adminPhones()],
    ),
    pool.query(
      `select count(*) filter(where tags ? 'restricted:+92') as country,count(*) filter(where tags ? 'restricted:nonbuyer') as stopped,
 count(*) filter(where tags ? 'agent-off') as paused,count(*) filter(where p.arjun_at is not null) as calls,
 count(*) filter(where p.checked_at is not null) as verified,count(*) filter(where p.facts ? 'founderReason' and p.approved_at is null) as requests,
 count(*) filter(where l.client_id is not null) as clients from leads l left join sales_profiles p on p.lead_id=l.id where l.workspace_id=$1`,
      [ws],
    ),
    pool.query(
      `select case when l.phone ~ '^[+]?(00)?92[0-9]{10}$' then '+92' when l.phone ~ '^[+]?91[0-9]{10}$' then '+91' else 'Other' end as region,count(*) as outbound,count(*) filter(where wa_template is not null) as templates
 from messages m join leads l on l.id=m.lead_id where m.workspace_id=$1 and m.direction='outbound' and m.state in ('sent','delivered','read') and m.sent_at>now()-interval '30 days' group by 1`,
      [ws],
    ),
  ]);
  return Response.json(
    {
      limits,
      stats: stats.rows[0],
      countries: countries.rows,
      leads: leads.rows.map((l) => ({
        ...l,
        blocked: suppressed(l),
        score: suppressed(l) ? 0 : score(l.facts ?? {}, !!l.checked_at),
        price: catalog(l.facts ?? {}),
        ready: !!(
          eligible(l.facts ?? {}) &&
          l.arjun_at &&
          l.checked_at &&
          !suppressed(l) &&
          !l.tags.includes('agent-off')
        ),
      })),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
const amount = z.number().int().positive().max(10000000).nullable();
const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('limits'), daily: amount, monthly: amount }),
  z.object({ action: z.literal('verify'), id: z.string(), evidence: z.string().trim().min(8).max(200) }),
  z.object({ action: z.literal('approve'), id: z.string(), at: z.string().datetime() }),
  z.object({ action: z.enum(['pause', 'resume', 'block', 'restore']), id: z.string() }),
]);
export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) return fail('Invalid origin', 403);
  const auth = await getAuthContext();
  if (auth?.role !== 'owner') return fail('Owner access required', 403);
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return fail('Invalid request', 403);
  const result = body.safeParse(await req.json().catch(() => null));
  if (!result.success) return fail('Check your entries and try again.');
  const a = result.data,
    ws = auth.workspaceId;
  if (a.action === 'limits') {
    await pool.query(
      'insert into sales_limits(workspace_id,daily,monthly,updated_by) values($1,$2,$3,$4) on conflict(workspace_id) do update set daily=$2,monthly=$3,updated_by=$4,updated_at=now()',
      [ws, a.daily, a.monthly, auth.userId],
    );
    return Response.json({ saved: true });
  }
  const c = await pool.connect();
  try {
    await c.query('begin');
    const {
      rows: [l],
    } = await c.query('select * from leads where workspace_id=$1 and id=$2 for update', [ws, a.id]);
    if (
      !l ||
      adminPhones().includes(l.phone) ||
      restrictedPhone(l.phone) ||
      l.tags.includes('restricted:+92') ||
      l.tags.includes('opted-out')
    )
      return fail('Contact restricted', 403);
    await c.query('insert into sales_profiles(workspace_id,lead_id) values($1,$2) on conflict do nothing', [
      ws,
      a.id,
    ]);
    const {
      rows: [p],
    } = await c.query('select * from sales_profiles where workspace_id=$1 and lead_id=$2 for update', [ws, a.id]);
    if (a.action === 'verify') {
      if (suppressed(l)) return fail('Restricted contact');
      const docs = await c.query(
        "select 1 from messages where workspace_id=$1 and lead_id=$2 and direction='inbound' and kind in ('image','document') limit 1",
        [ws, a.id],
      );
      if (!docs.rowCount) return fail('A business document must be received before registry verification.');
      const gst = a.evidence.toUpperCase().match(/\b\d{2}[A-Z0-9]{13}\b/)?.[0];
      if (gst && !validGstin(gst)) return fail('Check GSTIN transcription');
      if (!/^(GST|UDYAM|MSME|TRADE)/i.test(a.evidence))
        return fail('Start with GST, Udyam, MSME or Trade and add the registry reference.');
      await c.query(
        'update sales_profiles set checked_by=$3,checked_at=now(),evidence=$4 where workspace_id=$1 and lead_id=$2',
        [ws, a.id, auth.userId, a.evidence],
      );
    } else if (a.action === 'approve') {
      if (
        !p.arjun_at ||
        !p.checked_at ||
        !eligible(p.facts) ||
        suppressed(l) ||
        l.tags.includes('agent-off') ||
        Date.parse(a.at) <= Date.now()
      )
        return fail('Complete all checks and select a future time.');
      await c.query('select pg_advisory_xact_lock(hashtext($1))', [ws]);
      if (
        (
          await c.query(
            'select 1 from agent_meetings where workspace_id=$1 and outcome is null and (lead_id=$2 or at=$3)',
            [ws, a.id, a.at],
          )
        ).rowCount
      )
        return fail('This lead or time already has a meeting.', 409);
      await c.query(
        'update sales_profiles set approved_by=$3,approved_at=now() where workspace_id=$1 and lead_id=$2',
        [ws, a.id, auth.userId],
      );
      await c.query(
        `insert into agent_meetings(workspace_id,lead_id,at,brief) values($1,$2,$3,$4) on conflict(lead_id) do update set at=$3,brief=$4,outcome=null,outcome_at=null,outcome_note='',reminded_at=null`,
        [ws, a.id, a.at, '[Founder] ' + p.facts.founderReason],
      );
    } else {
      const tags = new Set<string>(l.tags);
      if (a.action === 'pause' || a.action === 'block') {
        tags.add('agent-off');
        if (a.action === 'block') tags.add('restricted:manual');
        await c.query('update sales_profiles set consent_at=null where workspace_id=$1 and lead_id=$2', [
          ws,
          a.id,
        ]);
      } else if (a.action === 'restore') {
        for (const t of ['restricted:manual', 'restricted:nonbuyer', 'ai:not_buyer', 'ai:bot']) tags.delete(t);
        tags.add('agent-off');
        tags.add('sales:reviewed');
      } else if (!suppressed(l)) tags.delete('agent-off');
      await c.query(
        'update leads set tags=$3::jsonb,in_pipeline=case when $4 then false when $5 and client_id is null then true else in_pipeline end where workspace_id=$1 and id=$2',
        [ws, a.id, JSON.stringify([...tags]), a.action === 'block', a.action === 'restore'],
      );
    }
    await c.query('commit');
    return Response.json({ saved: true });
  } finally {
    await c.query('rollback').finally(() => c.release());
  }
}
