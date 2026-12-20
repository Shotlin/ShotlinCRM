s=open('tmp/digidab/servicing.py').read().split('summary=f.open()')[0]
s=s.replace("v2-Servicing'","v2-Final'").replace("  put(p,48,517", """  if signed:put(p,367,432,'19 December 2026',8,87)
  put(p,48,517""")
exec(s)
orig=f.open('output/pdf/Shotlin-DigiDab-v2-Servicing.pdf')
for i in range(36):
 assert doc[i].get_text().replace('19 December 2026\n','')==orig[i].get_text().replace('19 December 2026\n',''),i
