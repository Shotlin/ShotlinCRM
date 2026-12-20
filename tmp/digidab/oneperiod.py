s=open('tmp/digidab/servicing.py').read().replace("v2-Servicing'","v2-Final'").replace("  put(p,48,517","  if signed:put(p,367,432,'19 December 2026',8,87)\n  put(p,48,517")
s=s.replace('7 months of servicing and 30 days of defect warranty from Go-live','Seven months of servicing included from Go-live').replace('Seven months of servicing and a 30-day warranty run together from','Seven months of servicing, including defect fixes, start at').replace('The first 30 days overlap the','Clauses 7.2 and 7.3 apply').replace('warranty. Clauses 7.2 and 7.3 apply throughout.','throughout the servicing period.').replace('The 30-day warranty runs concurrently. ','').replace('The 30-day warranty and seven months of servicing cover this scope under clause 7.','Seven months of servicing cover this scope under clause 7.').replace('separate warranties','additional commitments')
s=s.replace('   if t!=u:',"""   if n==10 and t.startswith('For 30 calendar'):u='For seven calendar months from Go-live (the Servicing Period), Shotlin corrects Defects in Annexures A and F at'
   if n==10 and t.startswith('7.1 Free'):u='7.1 Included defect correction'
   if n==14 and t.startswith('11.1'):u='11.1 Commitments'
   if n==14 and t.startswith('No further'):u='Shotlin does not guarantee uninterrupted operation, any specific business, financial or tax result, or'
   if n==14 and 'notify a warranty' in t:u=t.replace('a warranty','a service')
   if n==36 or n==30:u=u.replace('and the warranty','and the seven-month servicing')
   u=u.replace('warrants','confirms').replace('does not warrant','does not guarantee').replace('not a warranty','not a guarantee').replace('perform the warranty','provide servicing').replace('Warranty','Servicing').replace('warranty','servicing')
   if t!=u:""")
s=s.replace('if z>15 or','if z>10 or')
exec(s)
