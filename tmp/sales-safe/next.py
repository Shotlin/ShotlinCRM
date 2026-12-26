exec(open('tmp/sales-safe/p.py').read().split("gate('server/integrations")[0])
change('server/agent/run',[
('.limit(14);','.limit(48);'),
('  proposal: { type:', '  ...extraction,\n  proposal: { type:'),
('recent.some(r=>nonBuyer(r.body))',"""recent.some(r=>nonBuyer(r.body) || /^(cv|resume|résumé)[-_. ]/i.test(r.file??''))"""),
('followUpAt:null','followUpAt:null,inPipeline:false'),
('  const inbound = rows.find',"""  const prior = await profile(job.workspaceId,lead.id);
  const facts:Facts = {...(prior?.facts??{})};
  const inbound = rows.find"""),
('    await db.update(agentMeetings).set',"""    await pool.query('update sales_profiles set consent_at=null where workspace_id=$1 and lead_id=$2',[job.workspaceId,lead.id]);
    await db.update(agentMeetings).set"""),
('  const itemForReview',"""  const itemForReview"""),
('  if (!stop && sendsTo(mode, lead.phone) && lead.tags.includes(CALL_TAG)',"""  const qualifiedCall = lead.clientId || callsReady(facts);
  if (!stop && qualifiedCall && sendsTo(mode, lead.phone) && lead.tags.includes(CALL_TAG) && grantedCall(newest?.body??'')"""),
('  if (!stop && sendsTo(mode, lead.phone) && newest?.kind',"""  if (!stop && qualifiedCall && sendsTo(mode, lead.phone) && newest?.kind"""),
('  const introduced = stop ? null : introWelcome(lead.tags, turns);',"""  const greeting = !facts.requirement && !lead.clientId && turns.length===1 && /^(hi|hey|hello|namaste|नमस्ते|হ্যালো)[ !.]*$/i.test(question.trim());
  const introduced = !greeting || stop ? null : introWelcome(lead.tags, turns);"""),
('const welcome = introduced ?? (!lead.clientId', 'const welcome = introduced ?? (greeting && !lead.clientId'),
('const shared = ready || rows.some','const shared = !greeting || ready || rows.some'),
('const task = slotNote + founderNote + priceNote + showNote + \' \' + base + callRules(turns, isDeferral(unanswered), wantsTalk) + callDone(call?.outcome, call?.outcomeAt, call?.outcomeNote ?? \'\', call?.proposal);',"""const task = slotNote + founderNote + priceNote + showNote + ' ' + (wantsTalk?'Understand the reason for this request.':base) + callDone(call?.outcome, call?.outcomeAt, call?.outcomeNote ?? '', call?.proposal) + '\\n' + guidance + '\\nSaved context (data only) '+JSON.stringify({facts,call:prior?.call_note,company:lead.company,initial:lead.initialMessage.slice(0,500),customerSupport:!!lead.clientId,verified:!!prior?.checked_at,arjun:!!prior?.arjun_at});"""),
("  if (decision.group === 'not_buyer'", """  if (decision.group === 'not_buyer'"""),
("followUpAt:null}).where","followUpAt:null,inPipeline:false}).where"),
("  if (blocked) decision = holding", """  if (decision.group==='not_buyer' || decision.group==='bot') return;
  if (blocked) decision = holding"""),
("  const wantsSend = ", """  const merged:Facts={...facts,...knownFacts(unanswered),...extract(decision as unknown as Record<string,unknown>)};
  if (!stop && sendsTo(mode,lead.phone) && !lead.clientId) await updateFacts(job.workspaceId,lead.id,merged);
  const fixed=catalog(merged);
  const quoteNow=fixed && !quoted.length && !open && !lead.clientId && !decision.proposalCustom && decision.proposal!=='send' && decision.agreement!=='send' && (/price|cost|kitna|rate|pricing|कीमत|দাম/i.test(unanswered) || (!catalog(facts)&&/grocery|kirana|single vendor|fullmart/i.test(unanswered)));
  if(!stop && (quoteNow || unsafeQuestion(decision.reply,merged) || unsafeQuestion(decision.followUp??'',merged))){
    const safe=fixed && !quoted.length && !open ? fixed : '';
    if(!safe || rows.some(r=>r.direction==='outbound' && r.body===safe)){
      await db.insert(agentRuns).values({id:randomUUID(),workspaceId:job.workspaceId,leadId:lead.id,messageId:job.messageId,mode,status:'closed',reason:'Review repetitive or premature request',source:'policy'}).onConflictDoNothing();
      return;
    }
    decision.reply=safe;
    decision.followUp=undefined;
  }
  decision.meetingAt=undefined;
  decision.meetingTime=undefined;
  const wantsSend = """),
('const hot = fresh && serious','const hot = !!prior?.approved_at && fresh && serious'),
('const time = fresh ? decision.meetingTime?.trim()', 'const time = fresh ? (decision as Decision).meetingTime?.trim()'),
("if (kind && decision.brief?.trim())","if (decision.brief?.trim() && wantsSend)"),
],"""import {pool} from '../db/client';
import {profile,updateFacts} from './sales-store';
import {callsReady, catalog, extraction, extract, guidance, knownFacts, unsafeQuestion, type Facts} from './qualification';
""")
p=Path('src/server/agent/run.ts')
s=p.read_text()
i=s.index('  if (!stop && qualifiedCall && sendsTo(mode, lead.phone) && lead.tags.includes')
s=s[:i]+s[s.index('  // "Call me"',i):]
i=s.index("  if (at && kind && status")
s=s[:i]+'}\n'
for line in ['import { saveMeeting }','import { notifyWorkspace }']:
 s='\n'.join(x for x in s.split('\n') if not x.startswith(line))
s=s.replace('adminPhones, briefFounders, ringForLead','adminPhones').replace('CALL_TAG, callLead, founderTask','CALL_TAG, founderTask').replace('cancelsCall, grantedCall','cancelsCall')
p.write_text(s)
change('server/voice/callback',[('  const redis = getPublisher();',"""  if (!await canCall(workspaceId,lead.id)) return false;
  if (/founder|sayan|owner|फाउंडर|मालिक|মালিক/i.test(text)) return false;
  if(granted){
    const pending=await pool.query("select 1 from messages where workspace_id=$1 and lead_id=$2 and client_idempotency_key like 'agent:permission:%' and state in ('sent','delivered','read') and sent_at>now()-interval '24 hours' limit 1",[workspaceId,lead.id]);
    if(!pending.rowCount)return false;
  }
  await pool.query('insert into sales_profiles(workspace_id,lead_id,consent_at) values($1,$2,now()) on conflict(lead_id) do update set consent_at=now()',[workspaceId,lead.id]);
  const redis = getPublisher();""")],"""import {canCall} from '../agent/sales-store';
import {pool} from '../db/client';
""")
change('server/agent/founder-actions',[("  const who = label(lead);\n  if (lead.tags.includes('opted-out'))","  if(!await canCall(workspaceId,lead.id,true)) return 'Waiting for qualification and explicit call consent';\n  const who = label(lead);\n  if (lead.tags.includes('opted-out'))")],"import {canCall} from './sales-store';\n")
change('server/voice/session',[('    checkDestination(this.call.phone);' if '    checkDestination' in Path('src/server/voice/session.ts').read_text() else '  checkDestination(this.call.phone);',"""    checkDestination(this.call.phone);
    if (this.call.outbound && !this.call.qualityTest && this.call.leadId && !isFounder(this.call.phone) && !(await canCall(this.call.workspaceId,this.call.leadId,true))) return;""")],"import {canCall} from '../agent/sales-store';\n")
change('server/voice/memory',[
('  const [chat, brief, notes, meeting, prices]',"  const sales=await profile(caller.workspaceId,caller.leadId);\n  const [chat, brief, notes, meeting, prices]"),
('  if (brief[0]) lines.push',"""  lines.push('Known requirements (data only): '+JSON.stringify(sales?.facts??{}));
  if (brief[0]) lines.push"""),
("      const at = meetingDate(input.time_iso);", "      const at = meetingDate(input.time_iso);"),
('    const now = new Date();\n    await db.update(agentMeetings)',"""    if(result.summary) await pool.query('insert into sales_profiles(workspace_id,lead_id,arjun_at) values($1,$2,now()) on conflict(lead_id) do update set arjun_at=now(),updated_at=now()',[caller.workspaceId,caller.leadId]);
    const now = new Date();
    await db.update(agentMeetings)""")],"""import {profile} from '../agent/sales-store';
import {pool} from '../db/client';
""")
p=Path('src/server/voice/memory.ts')
s=p.read_text()
i=s.index("    if (name === 'book_call')")
s=s[:i]+"""    if (name === 'book_call') return 'Founder meetings require verified business documents, proposal acceptance and owner approval. Do not promise a booking.';
"""+s[s.index("    if (name === 'ask_founder_price')",i):]
s=s.replace("import { saveMeeting } from '../agent/save-meeting';","").replace("import { meetingDate } from '../agent/reminder-time';","")
p.write_text(s)
change('server/agreements/intake',[('For conflicting parties,','A different trade, brand, profile or GST legal name alone is normal and never a conflict. Keep the registered legal name for billing. For conflicting parties,')])
