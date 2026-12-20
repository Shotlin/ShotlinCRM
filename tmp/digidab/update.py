import hashlib,glob
s=open('tmp/digidab/publish.ts').read().split('const w=')[0]
orig='output/digidab/Shotlin-DigiDab-Development-Agreement'
def digest(f):return hashlib.sha256(open(f+'.pdf','rb').read()).hexdigest()
s+="""
const w='675988c3-1967-4531-ac99-6186410e84c4',id='deal-a35939f0-22bd-4c16-a511-367f1ab517bd';
const bytes=readFileSync(0);
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
if(hash(bytes)!=='NEW')throw Error('Wrong revision');
const check=await pool.query("select file_key,sign_fields from deal_documents where workspace_id=$1 and id=$2 and status='sent' and title='Shotlin DigiDab Development Agreement' and reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V1.0'",[w,id]);
if(check.rowCount!==1||check.rows[0].sign_fields[0].page!==30)throw Error('Check signature status');
const old=check.rows[0].file_key;
if(hash(await getPrivateMedia(old))!=='OLD')throw Error('Previous agreement differs');
const fileName='Shotlin-DigiDab-Development-Agreement-Updated.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Check stored bytes');
const result=await db.update(dealDocuments).set({fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,updatedAt:new Date(),signFields:FIELDS}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.fileKey,old),eq(dealDocuments.status,'sent'))).returning({id:dealDocuments.id,status:dealDocuments.status});
console.log(result);
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
""".replace("'NEW'","'"+digest(orig+'-Updated')+"'").replace("'OLD'","'"+digest(orig)+"'").replace('FIELDS',open(orig+'-Updated.fields.json').read())
open('tmp/digidab/update.ts','w').write(s)
