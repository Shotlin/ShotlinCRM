import sys,glob
sys.path.insert(0,'tmp/pdfs/lib')
import fitz
d=fitz.open(glob.glob('/Users/sayan/Downloads/Shotlin_Acad*pdf')[0])
for p in d:
 s=[s for b in p.get_text('dict')['blocks'] for l in b.get('lines',[]) for s in l['spans'] if s['text'].strip()]
 print(p.number+1,len(p.get_drawings()),s[2]['text'][:40],max(x['bbox'][3] for x in s if x['bbox'][1]<790))
 if p.number in (0,2,18):
  for x in s:print(*(round(z) for z in x['origin']),round(x['size'],1),hex(x['color']),x['text'][:24])
  print([(i['bbox']) for i in p.get_image_info()])
