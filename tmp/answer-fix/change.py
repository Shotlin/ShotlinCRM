from pathlib import Path
base=Path('src/server/agent')
p=base/'guard.ts'
p.write_text(p.read_text().replace('quoted: Set<number> = new Set()', 'quoted: Set<number> = new Set(), maxLength: 1200 | 3900 = 1200').replace('reply.length > 1_200','reply.length > maxLength'))
p=base/'turns.ts'
p.write_text(p.read_text().replace("row.direction === 'inbound' ? 700 : 1_400","row.direction === 'inbound' ? 4_096 : 1_400"))
p=base/'run.ts'
s=p.read_text().replace('amountsIn, checkReply','amountsIn').replace("import { checkReply, amountsIn }","import { amountsIn }")
s="import {detailRequest,detailPrompt,validateAnswer} from './detailed';\n"+s
s=s.replace("  const holding = (reason: string): Decision => ({ reply: HOLDING,", """  const detail = detailRequest(question);
  const holding = (reason: string): Decision => ({ reply: detail.detailed && /\\b(what|will|are|can|please|how|is|why)\\b/i.test(question) ? 'Thank you for the detailed questions. I need our team to review the terms before I can confirm them in writing.' : HOLDING,""")
s=s.replace('const showcase = /demo','const showcase = !detail.detailed && /demo')
s=s.replace('const ask = (model?: string) => askClaude(name, turns, task,',"""const prompt = detail.detailed ? task+'\\n'+detailPrompt(detail.count) : task;
  const ask = (model?: string) => askClaude(name, turns, prompt,""").replace('catch(() => askClaude(name, turns, task,','catch(() => askClaude(name, turns, prompt,')
i=s.index('  let blocked = checkReply')
j=s.index("  if (decision.group==='not_buyer'",i)
s=s[:i]+"""  let blocked = validateAnswer(decision,allowed,detail);
  if (blocked && (decision.model==='haiku' || (detail.detailed && decision.model!=='none'))) {
    const retryTask = prompt+'\\nRewrite once. The previous answer failed validation. Keep it under '+(detail.detailed?'2800':'950')+' characters. Cover each point concisely, with no unsupported pricing, payment details or private credentials.';
    decision = await askClaude(name,turns,retryTask,undefined,'sonnet',undefined,proposalFields,{workspaceId:job.workspaceId,task:'Reply',messageId:job.messageId}).catch(()=>holding('AI failed on retry'));
    blocked=validateAnswer(decision,allowed,detail);
  }
  if(detail.detailed){
    decision.proposal='none';
    decision.agreement='none';
    decision.priceQuestion=undefined;
  }
"""+s[j:]
s=s.replace('const quoteNow=fixed','const quoteNow=!detail.detailed && fixed').replace('const safe=fixed','const safe=!detail.detailed && fixed').replace('if (lead.tags.includes(PENDING_TAG) && !proposalUrl','if (!detail.detailed && lead.tags.includes(PENDING_TAG) && !proposalUrl')
p.write_text(s)
