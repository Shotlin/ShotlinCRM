import hashlib
q=open('tmp/digidab/publish.ts').read()
h=hashlib.sha256(open('output/pdf/Shotlin-DigiDab-v2.pdf','rb').read()).hexdigest()
s=q.split("if(createHash")[0].replace("V1.0","V2.0").replace("Development Agreement'","Development Agreement V2'")+"""
const old='deal-a35939f0-22bd-4c16-a511-367f1ab517bd';
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
if(hash(bytes)!=='DIGEST')throw Error('File check');
const a=await pool.query("select client_id,file_key from deal_documents where workspace_id=$1 and id=$2 and status='sent' and reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V1.0' and not exists(select 1 from deal_documents where workspace_id=$1 and reference=$3)",[w,old,reference]);
if(a.rowCount!==1||hash(await getPrivateMedia(a.rows[0].file_key))!=='366ec63ec5d75d0deb8bb6b2f1adc0486925f40f51fcf2466280181b8dbf5852')throw Error('Changed version');
const clientId=a.rows[0].client_id;
const fields=['client','developer'].map((role,i)=>({role,id:role,page:36,x:(55+249*i)/595,y:358/842,w:230/595,h:55/842}));
""".replace('DIGEST',h)
s+=next(l for l in q.splitlines() if l.startswith('const input=')).replace('clientId,title','clientId,sourceDocumentId:old,status:"draft",title').replace('12-18','12-19').replace('Days:25','Days:45').replace('25 calendar','45 calendar').replace('Four-role platform','Expanded operations, Accountant role, GitHub handover after full payment')+'\n'
s+=q[q.index('const fileName='):q.index('await applyCrmAction')].replace('Development-Agreement.pdf','Development-Agreement-V2.pdf')
s+=q[q.index('const id=await createDeal'):q.index('const link=')].replace('!==30','!==36')
s+='console.log(JSON.stringify({id,fields:check.rows[0].sign_fields.length,verified:true}));\n'+q[q.rindex('}\nmain().catch'):]
open('tmp/digidab/stage.ts','w').write(s)
