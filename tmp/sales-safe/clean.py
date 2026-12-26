from pathlib import Path
p=Path('src/server/agent/run.ts')
s=p.read_text().replace("import { language, welcomeFor }","import { language }")
s=s.replace("  const welcome = introduced ?? (!", "  const welcome = introduced ?? (!")
i=s.index('  const welcome =')
s=s[:i]+"""  const welcome: Decision|null = introduced ?? (greeting ? {reply: /नमस्ते/.test(question)?'नमस्ते! Shotlin में आपका स्वागत है। मैं कैसे मदद कर सकता हूँ?':/হ্যালো/.test(question)?'নমস্কার! কীভাবে সাহায্য করতে পারি?':'Hello! Welcome to Shotlin. How can I help?',group:'new',handover:false,reason:'Short greeting'}:null);
"""+s[s.index('  const ready:',i):]
s=s.replace("if (!stop && isClosed(turns))", "if (!stop && (isClosed(turns) || /^(thanks|thank you|not interested|no thanks|nahi chahiye|धन्यवाद|ধন্যবাদ)[.! ]*$/i.test(question.trim())))")
s=s.replace("  const recent = rows.filter", "  const recent = rows.filter").replace("  const rejected = !lead.clientId", "  const rejected = !reason && !lead.clientId")
s=s.replace("if (decision.group === 'not_buyer' || decision.group === 'bot' || (spoken && nonBuyer(spoken)))", "if (stop || decision.group === 'not_buyer' || decision.group === 'bot' || (spoken && nonBuyer(spoken)))").replace("if (mode === 'auto' && !lead.clientId) await db.update", "if (!stop && mode === 'auto' && !lead.clientId) await db.update")
s=s.replace('if (buyer) {','if (buyer && wantsSend) {')
s=s.replace("  if (!stop && qualifiedCall", "  if (!stop && qualifiedCall")
s=s.replace("  const spoken = job.voiceMediaId ? await transcribeVoiceNote(job.voiceMediaId, job.workspaceId).catch(() => null) : null;\n  const turns", """  const spoken = job.voiceMediaId ? await transcribeVoiceNote(job.voiceMediaId, job.workspaceId).catch(() => null) : null;
  if(spoken && !lead.clientId && nonBuyer(spoken)){
    if(mode==='auto') await db.update(leads).set({tags:sql`tags || '["restricted:nonbuyer","agent-off","no-followup"]'::jsonb`,followUpAt:null,inPipeline:false}).where(eq(leads.id,lead.id));
    return;
  }
  const turns""")
s=s.replace("const showcase = !ready", "const showcase = /demo|example|sample|portfolio|दिखा|দেখা/i.test(unanswered) && !ready")
s=s.replace("  if (wanted.length >= 15", "  if (!fixed && wanted.length >= 15")
s=s.replace("  const fresh = wantsAnotherCall", "  const fresh = wantsAnotherCall")
p.write_text(s)
p=Path('src/server/agent/restrictions.ts')
p.write_text(p.read_text().replace("return /^92\\d{10}$/.test(n)", "return /^92\\d{9,13}$/.test(n)"))
p=Path('src/server/voice/callback.ts')
p.write_text(p.read_text().replace("    if (meeting && !meeting.outcome && meetingPending", "    if (meeting?.brief.startsWith('[Founder]') && !meeting.outcome) return true;\n    if (meeting && !meeting.outcome && meetingPending"))
p=Path('src/server/agent/meetings.ts')
s=p.read_text().replace("name: leads.name, phone: leads.phone })\n    .from(agentMeetings)","name: leads.name, phone: leads.phone, tags:leads.tags })\n    .from(agentMeetings)").replace("soon.filter((row) => reminderDue", "soon.filter((row) => !row.tags.includes('agent-off') && !row.tags.includes('opted-out') && reminderDue")
p.write_text(s)
