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
const w='675988c3-1967-4531-ac99-6186410e84c4', title='Mobile Gallery · FullMart monthly subscription', reference='SHT-AGR-2612-MG-01';
const bytes=readFileSync(0);
if(createHash('sha256').update(bytes).digest('hex')!=='f15fc4601464092c2a305a8513389a81bff613ec48f151c1088ccf375d66084d')throw Error('PDF mismatch');
const owners=await pool.query("select user_id from workspace_members join users on users.id=user_id where workspace_id=$1 and role='owner' and users.name='Sayan'",[w]);
if(owners.rowCount!==1)throw Error('Verify workspace owner');

const dup=await pool.query("select id from deal_documents where workspace_id=$1 and (reference=$2 or title ilike '%mobile gallery%') union all select id from clients where workspace_id=$1 and (lower(company)='mobile gallery' or notes ilike '%06CRXPA7664Q1ZQ%')",[w,reference]);
if(dup.rowCount)throw Error('Check existing record');
const clientId='client-'+randomUUID();
const input=dealInputSchema.parse({kind:'agreement',clientId,title,reference,baseRupees:3000,gstRatePct:18,issuedOn:'2026-12-18',durationDays:30,brief:'Monthly FullMart plan INR 3000 + GST. Single vendor, sale offers and repair quotes. Testing target 20 calendar days, maximum 30 from kickoff. Renew one calendar month from recorded go-live.',milestones:[{title:'First month advance',trigger:'At signing',amountRupees:1500},{title:'First month balance',trigger:'Upon acceptance before release',amountRupees:1500}]});
const fields=[
  {
    "id": "client",
    "role": "client",
    "page": 11,
    "x": 0.09032359718748154,
    "y": 0.4287821851078636,
    "w": 0.37791739704173477,
    "h": 0.12350730688935282
  }
];
if(fields.length!==1||fields[0].page!==11||fields[0].role!=='client')throw Error('Field mismatch');
const fileName='Shotlin-Mobile-Gallery-Agreement.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Verify original');
await applyCrmAction(w,owners.rows[0].user_id,crmActionSchema.parse({type:'client.create',payload:{client:{id:clientId,name:'Mobile gallery',company:'Mobile gallery',email:'',phone:'',city:'Bahadurgarh',notes:'GSTIN 06CRXPA7664Q1ZQ. Shop No. 5, Main Rohtak Road, Bahadurgarh, Jhajjar, Haryana. Proprietorship. Confirm proprietor details and PIN before billing.',createdAt:new Date().toISOString()}}}));
const id=await createDeal(w,input);
await db.update(dealDocuments).set({fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'draft')));
await saveSignFields(w,id,fields);
const check=await pool.query("select file_key,sign_fields from deal_documents where workspace_id=$1 and id=$2 and status='draft'",[w,id]);
if(check.rows[0].sign_fields[0].page!==11||!(await getPrivateMedia(check.rows[0].file_key)).equals(bytes))throw Error('Verify file');
const link=await createShareLink(w,'agreement',id,title,15);
console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,id}));
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
