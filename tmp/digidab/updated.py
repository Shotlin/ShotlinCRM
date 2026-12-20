exec(open('tmp/digidab/newbase.py').read())
import re,json,os,collections
from PIL import Image
from pypdf import PdfReader
T='tmp/digidab/'
sys.path.insert(0,T+'fonts')
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
A='/Users/sayan/.codex/skills/shotlin-agreement/assets/'
assert not PdfReader(d.name).get_fields() and not any(list(p.widgets()) for p in d)
for font,weight in [('bricolage',680),('geist',480),('instrument',0)]:
 f=TTFont(glob.glob(A+font+'*.woff2')[0])
 if weight:instantiateVariableFont(f,{'wght':weight},inplace=True)
 f.flavor=None;f.save(T+font+'.ttf')
palette={'.1059 .1255 .3333':' .086 .078 .071','.1137 .1255 .1882':'.115 .103 .096','.2902 .3137 .4392':'.325 .3 .27','.7216 .4706 0':'.76 .205 .03','.1216 .4784 .302':'.52 .19 .045','.9529 .9608 .9804':'.949 .936 .912','.8745 .8863 .9255':'.85 .83 .8','.7216 .3608 0':'.78 .225 .022','.1647 .1843 .2902':'.16 .14 .12','.1843 .4353 .6902':'.74 .2 .04','.9333 .949 1':'.99 .933 .884','.6039 .6549 .851':'.93 .41 .21','.5412 .5647 .7059':'.46 .42 .38','.898 .9137 .9647':'.94 .92 .88','.8745 .902 .9843':'.96 .9 .84'}
paper=(.986,.981,.973);orange=(1,.302,.071);ink=(.084,.077,.069)
phone=os.getenv('CLIENT_MOBILE','')
contact='info@digidab.in'+(' / '+phone if phone else '')
address='1968A, Market Road, Karnal, Haryana'
notes=[];toc=[];logo=0;src=fitz.open(d.name)
for i,p in enumerate(d):
 data=p.get_text('dict')
 heads=[s for b in data['blocks'] for l in b.get('lines',[]) for s in l['spans'] if s['size']>16 or (i==0 and 13<s['size']<15)]
 x=p.get_contents()[0];raw=p.read_contents()
 for old,new in palette.items():
  for op in (' rg',' RG'):raw=raw.replace((old+op).encode(),(new+op).encode())
 raw,n=re.subn(rb'BT\s*/F\d+ (?:26\.66|37\.33|18\.66)\d* Tf.*?ET' if not i else rb'BT\s*/F\d+ 26\.66\d* Tf.*?ET',b'',raw,flags=re.S)
 assert n==len(heads),(i,n,len(heads))
 raw,k=re.subn(rb'BT\s*/F4 10\.6599998 Tf\s*1 0 0 -1 [\d.]+ 106[89] Tm.*?ET',b'',raw,flags=re.S)
 assert k==3,(k,i)
 d.update_stream(x,raw)
 p.draw_rect(p.rect,color=None,fill=paper,overlay=False)
 if i==0:
  for u in range(0,600,36):p.draw_line((u,0),(u,790),color=(.937,.924,.906),width=.35,overlay=False)
  for u in range(0,790,36):p.draw_line((0,u),(595,u),color=(.937,.924,.906),width=.35,overlay=False)
 r=fitz.Rect(p.get_image_info()[0]['bbox']);p.draw_rect(r+(-1,-1,1,1),color=None,fill=paper)
 logo=p.insert_image(r,filename=A+'shotlin.png',xref=logo)
 p.draw_line((48,789),(547,789),color=(.79,.76,.72),width=.55)
 p.draw_line((48,789),(83,789),color=orange,width=1.6)
 if i:p.draw_line((48,56),(547,56),color=(.82,.79,.74),width=.5)
 def put(x,y,t,size,width,font='geist',c=ink):
  file=T+font+'.ttf';ft=fitz.Font(fontfile=file);size=min(size,width/ft.text_length(t,fontsize=1))
  assert size>=6.7,(t,size)
  p.insert_text((x,y),t,fontname=font,fontfile=file,fontsize=size,color=c)
 if i!=16:put(487,801,'PAGE '+str(i+1-(i>16))+' OF 30',7.8,62,'bricolage')
 for h in heads:
  a,b=h['origin'];t=h['text']
  if h['size']<16:put(a,b,t,16,498,'instrument',(.64,.19,.04))
  else:
   put(a,b,t,30 if i==0 else 19.3,499,'bricolage')
   p.draw_rect((36,b-(20 if not i else 14),39,b),color=None,fill=orange)
   toc.append([1,t,i+1])
 if i==0:
  put(377,312,'Proprietorship',8,125)
  put(307,337,address,8,222)
  put(405,349,contact,7.7,130)
 if i==30:
  put(138,275,address,7.9,148)
  put(116,288,contact,8,168)
  put(366,312,'sayan@opslin.com / +91 97758 45587',7.8,168)
donor=fitz.open()
donor.insert_pdf(d,from_page=16,to_page=16)
d[15].show_pdf_page(fitz.Rect(0,372,594.96,773),donor,0,clip=fitz.Rect(0,63,594.96,464))
d.delete_page(16)
d.set_toc([[1,t,j-(j>=17)] for _,t,j in toc]);d.subset_fonts()
out='output/digidab/Shotlin-DigiDab-Development-Agreement-Updated'
d.save(out+'.pdf',deflate=True,garbage=4)
a=fitz.open(out+'.pdf')
assert len(a)==30
sheet=Image.new('RGB',(1080,6*306),'#ddd')
for i,p in enumerate(a):
 def words(pg):return collections.Counter(pg.get_text().split())
 def content(pg):
  return collections.Counter(t[4] for t in pg.get_text('words') if 58<t[1]<787)
 expected=content(src[i+(i>=16)])
 if i==15:expected+=content(src[16])
 miss=expected-content(p);added=content(p)-expected
 assert 'PAGE '+str(i+1)+' OF 30' in p.get_text()
 if i==15:p.get_pixmap().save(T+'join.png')
 if miss or added:print(i+1,miss,added)
 assert not miss and (i in (0,29) or not added)
 pix=p.get_pixmap(matrix=fitz.Matrix(.36,.36));sheet.paste(Image.frombytes('RGB',(pix.width,pix.height),pix.samples),(i%5*216,i//5*306))
 if i in (0,29):p.get_pixmap().save(T+'updated'+str(i)+'.png')
sheet.save(T+'all-new.png')
json.dump([dict(id='client',role='client',page=30,x=55/595,y=358/842,w=230/595,h=55/842)],open(out+'.fields.json','w'))
