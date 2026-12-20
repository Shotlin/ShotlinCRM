import sys,glob
sys.path.insert(0,'tmp/pdfs/lib')
import pymupdf as fitz
d=fitz.open(glob.glob('/Users/sayan/Downloads/Shotlin_DigiDab*pdf')[0])
