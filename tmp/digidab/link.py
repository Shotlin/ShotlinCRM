import hashlib,subprocess,re
name='Shotlin-DigiDab-v2-Final.pdf'
def txt(t):return re.sub(r'[_\s]+','',subprocess.check_output(['pdftotext','-layout','output/pdf/'+t,'-']).decode())
assert txt(name).replace('Executiondate:19December2026','Executiondate:')==txt('Shotlin-DigiDab-v2-Servicing.pdf')
s=open('tmp/digidab/service.ts').read()
s=s.replace('import {createShareLink}',"import {loadSigningView} from './src/server/services/deals/signing';\nimport {resolveShare,createShareLink}")
old=re.search("if\\(hash\\(bytes\\)!=='(.*?)'",s)[1]
s=s.replace(old,hashlib.sha256(open('output/pdf/'+name,'rb').read()).hexdigest()).replace('a1971c11fd3ef0863b19c71e91685ef2f9453769d1b39c5dcc9cb03615c68f91',old).replace('Shotlin-DigiDab-v2-Servicing.pdf',name)
s=s.replace("brief:a.brief+' Seven months of servicing included from Go-live under clause 7.5.'","signFields:a.signFields.filter(f=>f.role==='client')")
s=s.replace("const fileName=",'''if(a.durationDays!==45||a.baseAmountMinor!==4200000||a.gstRatePct!==18||!a.signFields.some(f=>f.role==='client'&&f.page===36)||!a.brief.includes('Seven months'))throw Error('Check terms');
const prev=await pool.query("select status from deal_documents where workspace_id=$1 and id=$2",[w,a.sourceDocumentId]);
if(prev.rows[0]?.status!=='sent')throw Error('Previous agreement status changed');
const fileName=''')
s=s.replace("console.log(b.status,b.durationDays,b.signFields.length,b.fileName);","""const link=await createShareLink(w,'agreement',id,title,15);
const check=await resolveShare(link.token);
const view=await loadSigningView(w,id);
console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,verified:check?.targetId===id&&check.workspaceId===w&&view.status==='sent'&&view.hasFile&&view.signBoxPages.join(',')==='36'&&!view.clientSignature&&view.baseMinor+view.gstMinor===4956000}));""")
open('tmp/digidab/link.ts','w').write(s)
