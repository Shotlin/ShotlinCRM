import {pool} from './src/server/db/client.ts';
import {nonBuyer,restrictedPhone} from './src/server/agent/restrictions.ts';
import {spending,profile} from './src/server/agent/sales-store.ts';
const ws=process.argv[2];
const {rows}=await pool.query("select l.id,l.phone,m.body from leads l join messages m on m.lead_id=l.id and m.workspace_id=l.workspace_id where l.workspace_id=$1 and m.direction='inbound' and m.sent_at>now()-interval '48 hours'",[ws]);
console.log('48-hour inbound',rows.length,'country',rows.filter(r=>restrictedPhone(r.phone)).length,'nonbuyer',rows.filter(r=>nonBuyer(r.body)).length);
const p=await profile(ws,rows[0].id);
console.log('profile read',!!p,'billing',await spending(ws,true));
console.log(JSON.stringify((await spending(ws,true)).service?.markets.filter(x=>x.country==='PK')));
console.log('dashboard query 0', (await pool.query(`
 select l.id,l.name,l.company,l.tags,l.phone,l.status,l.follow_up_at,l.client_id,p.facts,(select left(summary,600) from contact_briefs where workspace_id=l.workspace_id and lead_id=l.id) as previous_summary,
 (select left(body,350) from messages where workspace_id=l.workspace_id and lead_id=l.id and direction='inbound' and kind='text' and length(body)>20 order by sent_at desc limit 1) as customer_note,p.checked_at,p.approved_at,p.arjun_at,p.consent_at,
 (select left(split_part(body,'Transcript:',1),500) from lead_notes where workspace_id=l.workspace_id and lead_id=l.id and id like 'voice-%' order by created_at desc limit 1) as call_note,
 (select coalesce(sum(cost_usd),0) from agent_runs where workspace_id=l.workspace_id and lead_id=l.id) as model_usd,
 (select count(*) from messages m where m.lead_id=l.id and m.direction='inbound' and m.kind in ('document','image')) as uploads,
 (select at from agent_meetings where lead_id=l.id and outcome is null) as meeting
 from leads l left join sales_profiles p on p.lead_id=l.id and p.workspace_id=l.workspace_id
 where l.workspace_id=$1 and l.phone<>all($3::text[]) and ($2='' or concat_ws(' ',l.name,l.company,l.phone,l.tags::text,p.facts::text) ilike '%'||$2||'%')
 order by (p.facts->>'founderReason' is not null and p.approved_at is null) desc, l.last_activity_at desc nulls last limit 100`,[ws,'',[]])).rowCount);
console.log('dashboard query 1', (await pool.query(`select count(*) filter(where tags ? 'restricted:+92') as country,count(*) filter(where tags ? 'restricted:nonbuyer') as stopped,
 count(*) filter(where tags ? 'agent-off') as paused,count(*) filter(where p.arjun_at is not null) as calls,
 count(*) filter(where p.checked_at is not null) as verified,count(*) filter(where p.facts ? 'founderReason' and p.approved_at is null) as requests,
 count(*) filter(where l.client_id is not null) as clients from leads l left join sales_profiles p on p.lead_id=l.id where l.workspace_id=$1`,[ws])).rowCount);
console.log('dashboard query 2', (await pool.query(`select case when l.phone ~ '^[+]?(00)?92[0-9]{10}$' then '+92' when l.phone ~ '^[+]?91[0-9]{10}$' then '+91' else 'Other' end as region,count(*) as outbound,count(*) filter(where wa_template is not null) as templates
 from messages m join leads l on l.id=m.lead_id where m.workspace_id=$1 and m.direction='outbound' and m.state in ('sent','delivered','read') and m.sent_at>now()-interval '30 days' group by 1`,[ws])).rowCount);
await pool.end();
