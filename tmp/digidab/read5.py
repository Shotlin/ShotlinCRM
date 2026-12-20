import sys
for i,p in enumerate(open('v5.txt').read().split('\f')):
 if str(i+1) in sys.argv:print(i+1,' '.join(p.split()))
