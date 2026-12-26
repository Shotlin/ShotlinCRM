from pathlib import Path
def change(path,sub,imp=''):
 p=Path('src/'+path+'.ts')
 s=p.read_text()
 for a,b in sub:
  assert a in s,a
  s=s.replace(a,b,1)
 p.write_text(imp+s)
def gate(path,rel,flag,lines):
 change(path,[(a,a+'\n  '+b) for a,b in lines],"import { "+flag+" } from '"+rel+"restrictions';\n")
gate('server/integrations/whatsapp/send','../../agent/','checkDestination',[(a,'checkDestination(to);') for a in ['async function sendPayload(to: string, body: Record<string, unknown>) {','export async function cloudCallPermission(to: string): Promise<boolean> {','export async function cloudStartCall(to: string, sdpOffer: string): Promise<string> {']])
gate('worker/whatsapp/manager','../../server/agent/','checkDestination',[('async sendText(workspaceId: string, phone: string, body: string) {','checkDestination(phone);'),('media: { buffer: Buffer; mimeType: string; filename?: string; kind: string; caption?: string },\n  ) {','checkDestination(phone);')])
gate('server/voice/session','../agent/','checkDestination',[('async start() {','checkDestination(this.call.phone);')])
gate('server/services/messages/window-policy','../../agent/','suppressed',[('  m: Payload,\n) {',"if (suppressed(lead) || (lead.tags.includes('agent-off') && /^(agent|voice):/.test(m.clientIdempotencyKey ?? ''))) return false;")])
gate('server/services/messages/send','../../agent/','suppressed',[("if (!lead) throw new Error('Lead not found in this workspace');","if (suppressed(lead)) throw new Error('Contact restricted. No message was queued.');")])
gate('server/agent/founder-actions','./','suppressed',[('key: string, at?: Date | null): Promise<string> {',"if (suppressed(lead) || lead.tags.includes('agent-off')) return 'Contact restricted';")])
change('server/agent/run',[
('  if (!lead) return;',"""  if (!lead) return;
  const recent = rows.filter(r => r.direction === 'inbound').slice(0, 8);
  const rejected = !lead.clientId && !adminPhones().includes(lead.phone) && recent.some(r=>nonBuyer(r.body));
  if (suppressed(lead) || rejected || lead.tags.includes('agent-off')) {
    if (mode === 'auto' && (rejected || restrictedPhone(lead.phone)) && !lead.tags.some(t=>t.startsWith('restricted:'))) {
      const label = restrictedPhone(lead.phone) ? 'restricted:+92' : 'restricted:nonbuyer';
      await db.update(leads).set({tags:sql`tags || jsonb_build_array(${label}::text,'agent-off','no-followup')`,followUpAt:null}).where(eq(leads.id,lead.id));
    }
    return;
  }"""),
('  let blocked = checkReply',"""  if (decision.group === 'not_buyer' || decision.group === 'bot' || (spoken && nonBuyer(spoken))) {
    if (mode === 'auto' && !lead.clientId) await db.update(leads).set({tags:sql`tags || '["restricted:nonbuyer","agent-off","no-followup"]'::jsonb`,followUpAt:null}).where(eq(leads.id,lead.id));
    return;
  }
  let blocked = checkReply"""),(" && decision.group !== 'not_buyer' && decision.group !== 'bot'",""),("decision.group === 'not_buyer' ? null : time","time")],"import { suppressed, nonBuyer, restrictedPhone } from './restrictions';\n")
change('server/agent/sweep',[("where x.direction = 'inbound'", """join leads l on l.id=x.lead_id
    where not (l.tags ?| array['agent-off','opted-out','restricted:+92','restricted:nonbuyer']) and x.direction = 'inbound'""")])
for f,name in [('nudge','nudgeSilent'),('followup','followUpSilent')]:
 p=Path('src/server/agent/'+f+'.ts')
 s=p.read_text()
 start=s.index('export async function '+name)
 end=s.index('\n}',start)+2
 p.write_text(s[:start]+'export async function '+name+'() {\n  // Generic chasing is disabled, including paid inference.\n  return;\n}'+s[end:])
