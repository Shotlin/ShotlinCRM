import {db} from './src/server/db/client';
import {dealDocuments} from './src/server/db/schema';
import {and,eq} from 'drizzle-orm';
import {putPrivateMedia} from './src/server/storage';
import {pool} from './src/server/db/client';
import {applyCrmAction} from './src/server/services/crm/mutations';
import {crmActionSchema} from './src/server/services/crm/schemas';
import {createDeal,dealInputSchema,attachDealFile,saveSignFields} from './src/server/services/deals/store';
import {createShareLink} from './src/server/services/share/store';
import {getPrivateMedia} from './src/server/storage';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
async function main(){
const w='675988c3-1967-4531-ac99-6186410e84c4', title='Shotlin DigiDab Development Agreement V2', reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V2.0';
const bytes=readFileSync(0);

const old='deal-a35939f0-22bd-4c16-a511-367f1ab517bd';
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
if(hash(bytes)!=='a1971c11fd3ef0863b19c71e91685ef2f9453769d1b39c5dcc9cb03615c68f91')throw Error('File check');
const a=await pool.query("select client_id,file_key from deal_documents where workspace_id=$1 and id=$2 and status='sent' and reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V1.0' and not exists(select 1 from deal_documents where workspace_id=$1 and reference=$3)",[w,old,reference]);
if(a.rowCount!==1||hash(await getPrivateMedia(a.rows[0].file_key))!=='366ec63ec5d75d0deb8bb6b2f1adc0486925f40f51fcf2466280181b8dbf5852')throw Error('Changed version');
const clientId=a.rows[0].client_id;
const fields=['client','developer'].map((role,i)=>({role,id:role,page:36,x:(55+249*i)/595,y:358/842,w:230/595,h:55/842}));
const input=dealInputSchema.parse({kind:'agreement',clientId,sourceDocumentId:old,status:"draft",title,reference,baseRupees:42000,gstRatePct:18,issuedOn:'2026-12-19',durationDays:45,brief:'DigiDab Control Room. Expanded operations, Accountant role, GitHub handover after full payment, fixed fee, deployment on client server. 45 calendar days from Effective Kickoff. 30-day defect warranty from go-live.',milestones:[{title:'M1 - Advance',trigger:'At signing before kickoff',amountRupees:13860},{title:'M2 - First deliverables',trigger:'On staging delivery under clause 2.3',amountRupees:13860},{title:'M3 - Go-live',trigger:'On client server under clause 2.4',amountRupees:14280}]});
const fileName='Shotlin-DigiDab-Development-Agreement-V2.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Verify original');
const id=await createDeal(w,input);
await db.update(dealDocuments).set({fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'draft')));
await saveSignFields(w,id,fields);
const check=await pool.query("select file_key,sign_fields from deal_documents where workspace_id=$1 and id=$2 and status='draft'",[w,id]);
if(check.rows[0].sign_fields[0].page!==36||!(await getPrivateMedia(check.rows[0].file_key)).equals(bytes))throw Error('Verify file');
console.log(JSON.stringify({id,fields:check.rows[0].sign_fields.length,verified:true}));
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
