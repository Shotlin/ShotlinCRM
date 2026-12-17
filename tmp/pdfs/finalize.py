exec(open('tmp/pdfs/base.py').read())
from pypdf import PdfReader
from pathlib import Path
import shutil
assert not PdfReader(d.name).get_fields() and not any(list(p.widgets()) for p in d)
a=fitz.open('tmp/pdfs/a.pdf')
a.set_toc(d.get_toc())
a.set_metadata({**d.metadata,'format':'PDF 1.7','title':'AcadHire | Software Development Agreement | Shotlin','author':'Shotlin Digital Product Studio','producer':'Shotlin'})
out=Path('output/pdf/Shotlin-AcadHire-Agreement.pdf')
shutil.copyfile('tmp/pdfs/client.json',out.with_suffix('.fields.json'))
a.save(str(out),garbage=4,deflate=True)
for i in (0,18):
 p=a[i]
 names=['Company','Signatory','Designation','Address','Address2','GSTIN','Contact'] if not i else ['Company','Signatory','Designation','GSTIN','Address','Address2','Contact','ClientDate','ShotlinDate']
 for b in p.get_text('rawdict')['blocks']:
  for l in b.get('lines',[]):
   for s in l['spans']:
    u=next((c for c in s['chars'] if c['c']=='_'),None)
    if not u:continue
    x,y=u['origin']
    if 530<y<555:continue
    w=fitz.Widget();w.field_type=fitz.PDF_WIDGET_TYPE_TEXT;w.field_name=('Cover' if not i else 'Execution')+names.pop(0);w.rect=fitz.Rect(x,y-11,548 if x>290 else 288,y+0.2);w.text_fontsize=0;w.text_color=(.1,.1,.1);w.border_width=0;p.add_widget(w)
 assert not names
 if i:
  w=fitz.Widget();w.field_type=fitz.PDF_WIDGET_TYPE_SIGNATURE;w.field_name='AcadHireSignature';w.rect=fitz.Rect(47,431,286,534);w.border_width=0;p.add_widget(w)
form=out.with_name('Shotlin-AcadHire-Fillable.pdf')
a.save(str(form),garbage=4,deflate=True)
for file in (out,form):
 t=fitz.open(str(file));fields=PdfReader(str(file)).get_fields() or {}
 assert len(t)==19 and t.get_toc()==d.get_toc() and all(''.join(p.get_text().removesuffix("SIGN\n").split())==''.join(d[i].get_text().split()) for i,p in enumerate(t))
 print(file,len(fields),sum(len(list(p.widgets())) for p in t))
 t[-1].get_pixmap().save('tmp/pdfs/forms.png')
