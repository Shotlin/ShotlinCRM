from pathlib import Path
exec(open('tmp/sales-safe/p.py').read().split("gate('server/integrations")[0])
change('server/services/ai/analysis',[('  const { message } = row;',"""  const { message } = row;
  if (suppressed(row.lead) || row.lead.tags.includes('agent-off') || (!row.lead.clientId && message.direction==='inbound' && nonBuyer(message.body))) {
    await db.update(aiAnalysisRuns).set({state:'partial',errorCode:'policy_skip',completedAt:new Date()}).where(eq(aiAnalysisRuns.id,runId));
    return;
  }""")],"import {suppressed,nonBuyer} from '../../agent/restrictions';\n")
change('app/api/calls/outbound/route',[('phone: leads.phone })','phone: leads.phone,tags:leads.tags })'),('  const phone = lead?',"""  if(lead && suppressed(lead))return NextResponse.json({error:'Contact restricted'},{status:403});
  const phone = lead?""")],"import {suppressed} from '@/server/agent/restrictions';\n")
change('server/payments/send',[("!lead || !conversation || lead.tags.includes('opted-out')","!lead || !conversation || suppressed(lead) || (key.startsWith('agent:') && lead.tags.includes('agent-off'))"),("() => requireOpen(workspaceId,leadId)", """async () => {
    const [current] = await db.select().from(leads).where(and(eq(leads.id,leadId),eq(leads.workspaceId,workspaceId))).limit(1);
    if(!current || current.phone!==lead.phone || suppressed(current) || (key.startsWith('agent:') && current.tags.includes('agent-off')))throw Error('Contact restricted');
    await requireOpen(workspaceId,leadId);
  }""")],"import {suppressed} from '../agent/restrictions';\n")
change('worker/index',[('{ conversations, messages, outboundJobs, replyDrafts, workspaces }','{ conversations, messages, outboundJobs, replyDrafts, workspaces, leads }'),('        if (!await canDispatch(workspaceId,payload.lead,payload.message))',"""        const [latest]=await db.select().from(leads).where(and(eq(leads.id,payload.lead.id),eq(leads.workspaceId,workspaceId))).limit(1);
        if (!latest || latest.phone!==payload.lead.phone || !await canDispatch(workspaceId,latest,payload.message))""")])
change('server/agent/sales-store',[('l.client_id,p.*,','l.client_id,p.*, (select left(summary,600) from contact_briefs where workspace_id=l.workspace_id and lead_id=l.id) as previous_summary,'),('asOf: month.meta.at,','asOf: month.meta.at,\n    service:month.service,')])
change('server/agent/run',[('call:prior?.call_note','priorSummary:prior?.previous_summary,call:prior?.call_note'),('Tab tak bataiye, aap kab se start karne ka soch rahe ho?', ''),("  const shared = !greeting || ready ||", "  const shared = !greeting || ready ||"),("  const merged:Facts={...facts,...knownFacts(unanswered),...extract(decision as unknown as Record<string,unknown>)};", """  const hints=knownFacts(unanswered);
  const merged:Facts={...hints,...facts,...extract(decision as unknown as Record<string,unknown>)};
  if(hints.vendor)merged.vendor=hints.vendor;
  if(!merged.business && lead.company)merged.business=lead.company;
  if(!merged.modules && decision.proposalModules)merged.modules=decision.proposalModules;
  if(!merged.vendor && ['single','multi'].includes(decision.proposalVendor??''))merged.vendor=decision.proposalVendor;"""),
("if(!stop && (quoteNow || unsafeQuestion", "if(!stop && (quoteNow || unsafeQuestion"),
("    const safe=fixed && !quoted.length && !open ? fixed : '';", """    const safe=fixed && !quoted.length && !open && !lead.clientId && !decision.proposalCustom ? fixed : '';"""),
("  const wantsSend = sendsTo(mode, lead.phone)", "  const wantsSend = sendsTo(mode, lead.phone)"),
("if (!lead) return;\n  const recent", "if (!lead) return;\n  const recent")])
change('app/api/sales-control/route',[
('l.client_id,p.facts,',"""l.client_id,p.facts,(select left(summary,600) from contact_briefs where workspace_id=l.workspace_id and lead_id=l.id) as previous_summary,
 (select left(body,350) from messages where workspace_id=l.workspace_id and lead_id=l.id and direction='inbound' and kind='text' and length(body)>20 order by sent_at desc limit 1) as customer_note,"""),
("where l.workspace_id=$1 and ($2=''","where l.workspace_id=$1 and l.phone<>all($3::text[]) and ($2=''"),
("[ws, q],","[ws, q,adminPhones()],"),
("if (!l || restrictedPhone(l.phone)", "if (!l || adminPhones().includes(l.phone) || restrictedPhone(l.phone)"),
("if (a.action === 'verify') {","""if (a.action === 'verify') {
      if(suppressed(l))return fail('Restricted contact');
      const docs=await c.query("select 1 from messages where workspace_id=$1 and lead_id=$2 and direction='inbound' and kind in ('image','document') limit 1",[ws,a.id]);
      if(!docs.rowCount)return fail('A business document must be received before registry verification.');"""),
("    await c.query('commit');","""    await c.query('commit');"""),
("if (!req.headers", "if (!req.headers") ] if False else [
('l.client_id,p.facts,',"""l.client_id,p.facts,(select left(summary,600) from contact_briefs where workspace_id=l.workspace_id and lead_id=l.id) as previous_summary,
 (select left(body,350) from messages where workspace_id=l.workspace_id and lead_id=l.id and direction='inbound' and kind='text' and length(body)>20 order by sent_at desc limit 1) as customer_note,"""),
("where l.workspace_id=$1 and ($2=''","where l.workspace_id=$1 and l.phone<>all($3::text[]) and ($2=''"),
("[ws, q],","[ws, q,adminPhones()],"),
("if (!l || restrictedPhone(l.phone)", "if (!l || adminPhones().includes(l.phone) || restrictedPhone(l.phone)"),
("if (a.action === 'verify') {","""if (a.action === 'verify') {
      if(suppressed(l))return fail('Restricted contact');
      const docs=await c.query("select 1 from messages where workspace_id=$1 and lead_id=$2 and direction='inbound' and kind in ('image','document') limit 1",[ws,a.id]);
      if(!docs.rowCount)return fail('A business document must be received before registry verification.');"""),
("export async function POST(req: Request) {","""export async function POST(req: NextRequest) {
  if(!verifySameOrigin(req))return fail('Invalid origin',403);""")],"import {adminPhones} from '@/server/agent/alert';\nimport type {NextRequest} from 'next/server';\nimport {verifySameOrigin} from '@/server/http/security';\n")
p=Path('src/app/(crm)/sales-control/page.tsx')
s=p.read_text().replace('  model_usd: string;', '  previous_summary:string;customer_note:string;model_usd: string;').replace('    asOf: string;', '    service?:{markets:{country:string;paid:number;free:number;cost:number}[]};asOf: string;').replace("l.status + ' · ' + l.score + '/100'", "l.facts && Object.keys(l.facts).length ? l.status + ' · ' + l.score + '/100' : 'Awaiting assessment'").replace("f.requirement || 'No sales brief recorded yet.'", "f.requirement || l.previous_summary || (l.customer_note ? 'Recent customer message · '+l.customer_note : 'No sales brief recorded yet.')").replace('!l.blocked && !l.checked_at','!l.blocked && Number(l.uploads)>0 && !l.checked_at').replace('<p className="text-body-medium">Last 30 days',"""<p className="text-body-medium">Meta service messages this month</p>
            {b.service?.markets.map(m=><p key={m.country}>{m.country} · {m.paid} paid · {m.free} free · {money(m.cost)}</p>)}
            <p className="text-body-medium">Last 30 days""")
p.write_text(s)
