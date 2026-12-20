import sys,glob,re
sys.path.insert(0,'tmp/pdfs/lib')
import pymupdf as f
d=f.open(glob.glob('output/digidab/*Updated.pdf')[0])
for i,p in enumerate(d):
 for b in p.get_text('dict')['blocks']:
  for l in b.get('lines',[]):
   t=''.join(s['text'] for s in l['spans'])
   if re.search(r'\b25\b|V1\.0|Version 1|18 December|Annexure[s]? A to E|Annexure A, the total|Feature$|complete Day|day-by|plan in Annexure C|group/channel|INCLUDED - LITE|day plan|any other AI|30 pages|thirty pages|group-chat|[0-9] days from|\b20–25|19-22|[0-9] days,|25-day|Day 2[1-9]',t,re.I) and not 'PAGE 25' in t:print(i+1,[round(x) for x in l['bbox']],t)
