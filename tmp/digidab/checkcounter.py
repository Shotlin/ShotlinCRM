from PIL import Image
import sys
sys.path.insert(0,'tmp/pdfs/lib')
import pymupdf as f
d=f.open('output/pdf/Shotlin-DigiDab-V5-Amendment-Request.pdf')
im=Image.new('RGB',(5*241,2*340),'#ccc')
for i,p in enumerate(d):
 a=p.get_pixmap(matrix=f.Matrix(.4,.4));im.paste(Image.frombytes('RGB',(a.width,a.height),a.samples),(i%5*241,i//5*340))
 for b in p.get_text('blocks'):
  if b[2]>551 or b[3]>820:print(i,b[:4])
 if i in (3,6):p.get_pixmap(matrix=f.Matrix(.94,.94)).save('tmp/digidab/C'+str(i)+'.png')
im.save('tmp/digidab/C.png')
