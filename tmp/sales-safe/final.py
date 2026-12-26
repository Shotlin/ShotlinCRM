exec(open('tmp/sales-safe/p.py').read().split("gate('server/integrations")[0])
p=Path('src/components/layout/AppShell.tsx')
p.write_text(p.read_text().replace('import { RiCoinsLine }','import { RiCoinsLine, RiFilter3Line }').replace("  { to: '/costing'", "  { to: '/sales-control', label: 'Sales control', icon: RiFilter3Line },\n  { to: '/costing'"))
change('server/services/messages/window-policy',[("  const template = m.waTemplate;", """  const template = m.waTemplate;
  if (template && !isOwner(lead.phone) && !key.startsWith('agent:proof:')) {
    const {spending} = await import('../../agent/sales-store');
    if ((await spending(workspaceId)).paused) return false;
  }""")])
change('server/agent/meetings',[('    if (!current ||',"""    if (row.meeting.brief.startsWith('[Founder]')) continue;
    if (!current ||"""),('    if (now - meeting.at',"""    if (meeting.brief.startsWith('[Founder]') || !await canCall(meeting.workspaceId,lead.id,true)) continue;
    if (now - meeting.at"""),('    const ai = aiTakes',"""    if (!row.meeting.brief.startsWith('[Founder]')) continue;
    const ai = aiTakes"""),('if (!voiceOn() && due.some((row) => !aiTakes.has(row.meeting.leadId)))',"if (!voiceOn() && due.some((row) => row.meeting.brief.startsWith('[Founder]')))")],"import {canCall} from './sales-store';\n")
change('server/agent/save-meeting',[('  const [existing]',"""  if (brief.startsWith('[Founder]') && !(await profile(workspaceId,leadId))?.approved_at) throw new Error('Owner approval required');
  const [existing]"""),('  void prepareMeetingCall','  if (!brief.startsWith(\'[Founder]\')) void prepareMeetingCall')],"import {profile} from './sales-store';\n")
change('server/agent/founder-actions',[('Shotlin se ${when}', 'Shotlin ke AI engineer Arjun se ${when}')])
change('server/voice/callback',[('Shotlin se Arjun baat','Shotlin ke AI engineer Arjun baat')])
p=Path('src/server/agent/run.ts')
s=p.read_text().replace('callDone, callRules,','callDone,').replace('recent.some(r=>','(lead.tags.includes(\'sales:reviewed\')?recent.slice(0,1):recent).some(r=>')
s=s[:s.index('  // Founders are messaged only')]+s[s.index('  // The project brief is kept'):]
s=s.replace("  const ready: Decision | null = stop ?", """  const ready: Decision | null = stop ?""")
p.write_text(s)
for name in ['call','agent']:
 p=Path('docs/ai-brain/'+name+'.md')
 s=p.read_text()
 if name=='agent':
  s='\n'.join(l for i,l in enumerate(s.splitlines(),1) if i not in [13,18,19,28,39,53,101,174])
 p.write_text(s+"""

# Current sales and meeting policy (overrides earlier examples)
Use previous messages, saved facts, quotations and call summaries. Respond simply in the customer's language. Never ask for requirements or dates already given. For FullMart, single-vendor grocery and other catalogue work, give the current applicable price without asking a budget. Never suggest a budget range. For custom development ask only when necessary. Explain outcomes without developer terminology.
Disclose Arjun as the AI chief engineer before a call. No founder booking, promise or escalation on demand. Ask the reason only if missing. Collect only missing business facts and timing. A GST legal name may differ from the brand. Verification is by an owner using registry evidence. An accepted proposal or agreement stage, Arjun consultation, verified documents and separate owner approval are required. Do not send follow-ups to silence. Employment, internship, CV and unpaid partnerships are non-sales. A student buying software is a buyer.
""")
