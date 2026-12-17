exec(open('tmp/pdfs/base.py').read())
import html,json,base64,pathlib
A=pathlib.Path.home()/'.codex/skills/shotlin-agreement/assets'
def url(f):return 'data:image/png;base64,'+base64.b64encode(f.read_bytes()).decode()
h='<meta charset=utf-8><style>'
for name,f in [('G','geist'),('B','bricolage'),('I','instrument')]:
 h+=f'@font-face{{font-family:{name};src:url({next(A.glob(f+"*.woff2")).as_uri()});font-weight:100 900}}'
h+='''@page{size:595pt 842pt;margin:0}body{margin:0;color:#211e1a;font:10pt G}section{position:relative;width:595pt;height:842pt;break-after:page;background:#fbfaf8}section:first-of-type{background:linear-gradient(#100d0a07 1px,transparent 1px),linear-gradient(90deg,#100d0a07 1px,transparent 1px),#f6f4f0;background-size:40pt 40pt}span,img,i{position:absolute;white-space:pre;line-height:1;transform-origin:0 50%;box-sizing:border-box}img{object-fit:contain}</style>'''
for n,p in enumerate(d,1):
 def X(x):return 39+(x-53)*517/489
 def Y(y):return 76+(y-59)*min(1.19,683/(mx-59))+(36 if n==19 and y>410 else 0)
 s=[s for b in p.get_text('dict')['blocks'] for l in b.get('lines',[]) for s in l['spans'] if s['text'].strip()]
 mx=max(x['origin'][1] for x in s if x['origin'][1]<790)
 h+='<section>'
 def box(x,y,w,t,c,extra=''):
  global h
  h+=f'<i style="left:{x}pt;top:{y}pt;width:{w}pt;height:{t}pt;background:{c};{extra}"></i>'
 def img(src,x,y,w,t):
  global h
  h+=f'<img src="{src}" style="left:{x}pt;top:{y}pt;width:{w}pt;height:{t}pt">'
 img(url(A/'shotlin.png'),39,15,82,34)
 box(39,54,517,.7,'#ccc6bc');box(39,787,517,.7,'#ccc6bc');box(39,68,8,8,'#ff4d12')
 cells={}
 for a in p.get_drawings():
  if a['type']!='f' or a['rect'].height<8:continue
  r=a['rect'];cells[tuple(r)]=r
  bg='#191714' if a['fill'][0]<.5 else '#f0ede7' if a['fill'][0]<.99 else '#fff'
  if n==1 and 430<r.y0<450:bg='#ffe0d2'
  box(X(r.x0),Y(r.y0),X(r.x1)-X(r.x0),Y(r.y1)-Y(r.y0),bg,'border-bottom:.45pt solid #dcd7cf')
 for s1 in s:
  x,y=s1['origin'];v=s1['text'].strip();sz=round(s1['size'],1);b='Bold' in s1['font']; left=X(x);top=Y(y);w=556-left;f='G';weight=640 if b else 400;c='#211e1a';extra=''
  if y<50:left=183;top=36;w=373;sz=8;c='#56514b';extra='letter-spacing:.55pt'
  elif y>790:
   top=807;sz=8;c='#56514b'
   if x>400:left=514;w=44;weight=680
  elif s1['color']==0xaa740a:left=54;sz=8.6;c='#bc3508';extra='letter-spacing:1pt'
  elif sz in [19,30,12.5]:
   f='B';sz={19:24,30:40,12.5:13.3}[sz];extra='letter-spacing:-.035em'
   if sz==13.3:box(31,top-9,2.3,10,'#ff4d12')
  elif sz==15:f='I';sz=22;c='#ad330b'
  elif sz==10.5:
   r=next(r for r in cells.values() if r.contains(fitz.Point(x,y)))
   left=X(r.x0)+6;w=X(r.x1)-left-5;sz=10
   if s1['color']==0xffffff:c='#fff';sz=9.8
   elif x<60 and n not in (1,19):weight=600
   if n==1 and 440<y<460:weight=700
  elif sz==9:c='#56514b'
  else:sz=10.9
  h+=f'<span data-w="{w}" style="left:{left}pt;top:{top-sz*.83}pt;font:{weight} {sz}pt/1 {f};color:{c};{extra}">{html.escape(v)}</span>'
 if n==19:
  img(url(pathlib.Path('output/orkut/signature.png')),319,Y(356),209,105)
  img('data:image/jpeg;base64,'+base64.b64encode(d.extract_image(739)['image']).decode(),40,Y(480),123,74)
  json.dump([dict(id='client',role='client',page=19,x=47/595,y=Y(357)/842,w=240/595,h=104/842)],open('tmp/pdfs/client.json','w'))
 h+='</section>'
open('tmp/pdfs/a.html','w').write(h)
