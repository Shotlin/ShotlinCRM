exec(open('tmp/digidab/scan.py').read().split('for i,p')[0])
d=f.open('output/pdf/Shotlin-DigiDab-v2-OpenRouter.pdf')
for i in [10,11,12,14,15,29,35,36]:
 for b in d[i-1].get_text('blocks'):
  if b[1]<66 or b[1]>783:continue
  print(i,round(b[1]),round(b[3]),b[4][:39].strip().replace('\n',' '))
