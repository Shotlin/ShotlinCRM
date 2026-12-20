s=open('tmp/digidab/final.py').read().replace("Shotlin-DigiDab-v2'","Shotlin-DigiDab-v2-Servicing'").replace("if n==6:", """if n==1 and t.startswith('30 days free'):u='7 months of servicing and 30 days of defect warranty from Go-live'
   if t=='Post-launch warranty':u='Post-launch service'
   if t.startswith('30 days of free defect'):u='Seven months of servicing and a 30-day warranty run together from'
   if 'optional support plan afterwards' in t:u='Go-live. Clause 7 sets the coverage and response targets.'
   if n==6 and t.startswith('Full consideration; warranty'):u='Full consideration. Support'
   if n==6 and t.startswith('begins (clause 7)'):u='runs from Go-live (clause 7)'
   if n==10 and 536<r.y0<595:
    p.add_redact_annot((r.x0,r.y0+3,r.x1,r.y1-3),fill=False)
    continue
   if n==6:""").replace("if n==1:put(p,48,682", """if n==10:
  put(p,48,547,'7.5   Seven months of included servicing',11,495,'bricolage')
  for k,line in enumerate([
   'For seven calendar months from Go-live, Shotlin will provide technical support, troubleshoot issues, fix defects',
   'and make minor performance improvements to the agreed software at no extra fee. The first 30 days overlap the',
   'warranty. Clauses 7.2 and 7.3 apply throughout. New features, hosting administration and third-party costs are',
   'excluded. Further service requires a separate agreement. The Client may appoint another maintainer under clause 9.4.'
  ]):put(p,48,562+k*12.5,line,9.2)
 if n==1:put(p,48,682""").replace("min(547-x,r.width+5) if n!=6 else 499","(315 if n==1 and x>220 and 'servicing' in u else 279 if n==2 and 530<y<560 else 69 if n==6 and x>400 else min(547-x,r.width+5) if n!=6 else 499)").replace("('05   Included improvements'","('05   Included improvements'").replace("('06   Ownership and GitHub'","""('06   Seven months of servicing','The price includes seven calendar months of technical support, troubleshooting, defect fixes and minor performance improvements from Go-live. The 30-day warranty runs concurrently. Further service requires a separate agreement.'),
('07   Ownership and GitHub'""").replace("'WARRANTY','30 days'","'SERVICING','7 months'").replace("The 30-day warranty covers F as part of A.","The 30-day warranty and seven months of servicing cover this scope under clause 7.").replace("The fee includes these additions.","The fee includes these additions and seven months of servicing from Go-live.")
open('tmp/digidab/servicing.py','w').write(s)
