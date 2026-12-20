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
const w='675988c3-1967-4531-ac99-6186410e84c4', title='Shotlin DigiDab Development Agreement', reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V1.0';
const bytes=readFileSync(0);
if(createHash('sha256').update(bytes).digest('hex')!=='7515f052c76a98fbcebfaa46c7e28fce59fb275bab61a4421b1e09951a7505ff')throw Error('PDF mismatch');
const owners=await pool.query("select user_id from workspace_members join users on users.id=user_id where workspace_id=$1 and role='owner' and users.name='Sayan'",[w]);
if(owners.rowCount!==1)throw Error('Verify workspace owner');

const dup=await pool.query("select id from deal_documents where workspace_id=$1 and (reference=$2 or title ilike '%digidab%') union all select id from clients where workspace_id=$1 and (lower(company) in ('soni enterprises','digidab') or notes ilike '%06LFNPS1389M1ZC%')",[w,reference]);
if(dup.rowCount)throw Error('Check existing record');
const clientId='client-'+randomUUID();
const input=dealInputSchema.parse({kind:'agreement',clientId,title,reference,baseRupees:42000,gstRatePct:18,issuedOn:'2026-12-18',durationDays:25,brief:'DigiDab Control Room. Four-role platform, fixed fee, deployment on client server. 25 calendar days from Effective Kickoff. 30-day defect warranty from go-live.',milestones:[{title:'M1 - Advance',trigger:'At signing before kickoff',amountRupees:13860},{title:'M2 - First deliverables',trigger:'On staging delivery under clause 2.3',amountRupees:13860},{title:'M3 - Go-live',trigger:'On client server under clause 2.4',amountRupees:14280}]});
const fields=[{"id": "client", "role": "client", "page": 30, "x": 0.09243697478991597, "y": 0.4251781472684085, "w": 0.3865546218487395, "h": 0.06532066508313539}];
if(fields.length!==1||fields[0].page!==30||fields[0].role!=='client')throw Error('Field mismatch');
const fileName='Shotlin-DigiDab-Development-Agreement.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Verify original');
await applyCrmAction(w,owners.rows[0].user_id,crmActionSchema.parse({type:'client.create',payload:{client:{id:clientId,name:'Paras Soni',company:'Soni Enterprises (DigiDab)',email:'info@digidab.in',phone:'',city:'Karnal',notes:'GSTIN 06LFNPS1389M1ZC. 1968A, Market Road, Karnal, Haryana. Proprietorship. Confirm mobile at signing and PIN before invoicing.',createdAt:new Date().toISOString()}}}));
const id=await createDeal(w,input);
await db.update(dealDocuments).set({fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'draft')));
await saveSignFields(w,id,fields);
const check=await pool.query("select file_key,sign_fields from deal_documents where workspace_id=$1 and id=$2 and status='draft'",[w,id]);
if(check.rows[0].sign_fields[0].page!==30||!(await getPrivateMedia(check.rows[0].file_key)).equals(bytes))throw Error('Verify file');
const link=await createShareLink(w,'agreement',id,title,15);
console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,id}));
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
