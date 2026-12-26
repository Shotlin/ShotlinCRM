import { pool } from '../db/client';
import { report } from '../costing/report';
import { callsReady, type Facts } from './qualification';
import { suppressed } from './restrictions';

export async function profile(ws: string, id: string) {
  const {
    rows: [row],
  } = await pool.query(
    `select l.phone,l.tags,l.client_id,p.*, (select left(summary,600) from contact_briefs where workspace_id=l.workspace_id and lead_id=l.id) as previous_summary, (select left(split_part(body,'Transcript:',1),900) from lead_notes where workspace_id=l.workspace_id and lead_id=l.id and id like 'voice-%' order by created_at desc limit 1) as call_note from leads l left join sales_profiles p on p.lead_id=l.id and p.workspace_id=l.workspace_id where l.workspace_id=$1 and l.id=$2`,
    [ws, id],
  );
  return row;
}
export async function updateFacts(ws: string, id: string, facts: Facts) {
  await pool.query(
    `insert into sales_profiles(workspace_id,lead_id,facts)
 select workspace_id,id,$3::jsonb from leads where workspace_id=$1 and id=$2
 on conflict(lead_id) do update set facts=sales_profiles.facts||excluded.facts,updated_at=now() where sales_profiles.workspace_id=excluded.workspace_id`,
    [ws, id, JSON.stringify(facts)],
  );
}
export async function canCall(ws: string, id: string, consent = false) {
  const row = await profile(ws, id);
  return (
    !!row &&
    !suppressed(row) &&
    !row.tags.includes('agent-off') &&
    (row.client_id || callsReady(row.facts ?? {})) &&
    (!consent || (row.consent_at && Date.now() - Number(row.consent_at) < 10 * 60_000))
  );
}
export async function spending(ws: string, force = false) {
  const {
    rows: [limits],
  } = await pool.query('select daily,monthly from sales_limits where workspace_id=$1', [ws]);
  if (!limits?.daily && !limits?.monthly && !force) return { paused: false, warning: false };
  const [day, month] = await Promise.all([report(ws, 'today'), report(ws, 'month')]);
  const daily = limits?.daily ?? null,
    monthly = limits?.monthly ?? null;
  const ratio = Math.max(daily ? day.totals.messages / daily : 0, monthly ? month.totals.messages / monthly : 0);
  const unknown = !!((daily && !day.meta.known) || (monthly && !month.meta.known));
  return {
    daily,
    monthly,
    today: day.totals.messages,
    month: month.totals.messages,
    known: month.meta.known,
    asOf: month.meta.at,
    service: month.service,
    unknown,
    paused: unknown || ratio >= 1,
    warning: ratio >= 0.8,
  };
}
