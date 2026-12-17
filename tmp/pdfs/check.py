exec(open('tmp/pdfs/base.py').read())
from PIL import Image
import collections,re
a=fitz.open('tmp/pdfs/a.pdf')
print(len(a))
sheet=Image.new('RGB',(1200,1360),'white')
for n,p in enumerate(a):
 pix=p.get_pixmap(matrix=fitz.Matrix(.40,.40))
 sheet.paste(Image.frombytes("RGB",(pix.width,pix.height),pix.samples),((n%5)*240,(n//5)*340))
 if n==18:p.get_pixmap().save('tmp/pdfs/end.png')
 def words(q):return collections.Counter(q.get_text().split())
 if words(d[n])!=words(p):print(n+1,list((words(d[n])-words(p)).items())[:4],list((words(p)-words(d[n])).items())[:4])
sheet.save('tmp/pdfs/grid.png')
