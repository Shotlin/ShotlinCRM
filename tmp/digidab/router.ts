import {db} from './src/server/db/client';
import {dealDocuments} from './src/server/db/schema';
import {and,eq} from 'drizzle-orm';
import {putPrivateMedia} from './src/server/storage';
import {pool} from './src/server/db/client';
import {applyCrmAction} from './src/server/services/crm/mutations';
import {crmActionSchema} from './src/server/services/crm/schemas';
import {createDeal,dealInputSchema,attachDealFile,saveSignFields} from './src/server/services/deals/store';
import {loadSigningView} from './src/server/services/deals/signing';
import {resolveShare,createShareLink} from './src/server/services/share/store';
import {getPrivateMedia} from './src/server/storage';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
async function main(){
const w='675988c3-1967-4531-ac99-6186410e84c4', title='Shotlin DigiDab Development Agreement V2', reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V2.0';
const bytes=readFileSync(0);


const id='deal-9189f940-1bde-4772-b9dd-772442d378cf';
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
if(hash(bytes)!=='1a8e3cd4321bafd2b2f96f1f227164dffff4bd7905c5f64d7c878e76f0a95cea')throw Error('Wrong file');
const [a]=await db.select().from(dealDocuments).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'sent'),eq(dealDocuments.reference,reference)));
if(!a||a.signFields.length!==1||hash(await getPrivateMedia(a.fileKey))!=='003c420f6e701f482c17edc2063e4e0645b491fc4e98f906291bc9d46d09f3eb')throw Error('Version changed');
if(a.durationDays!==45||a.baseAmountMinor!==4200000||a.gstRatePct!==18||!a.signFields.some(f=>f.role==='client'&&f.page===36)||!a.brief.includes('Seven calendar months'))throw Error('Check terms');
const prev=await pool.query("select status from deal_documents where workspace_id=$1 and id=$2",[w,a.sourceDocumentId]);
if(prev.rows[0]?.status!=='sent')throw Error('Previous agreement status changed');
const fileName='Shotlin-DigiDab-v2-OpenRouter.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Storage mismatch');
const [b]=await db.update(dealDocuments).set({brief:'DigiDab Control Room. Fixed fee, 45 calendar days from Effective Kickoff. Seven calendar months of servicing included from Go-live. GitHub handover after full payment. Client supplies and funds OpenRouter. Estimated initial training and testing credits INR 1,000 to 2,000.',fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,signFields:a.signFields.filter(f=>f.role==='client'),updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'sent'),eq(dealDocuments.fileKey,a.fileKey),eq(dealDocuments.updatedAt,a.updatedAt))).returning();
if(!b||!b.signFields.every(f=>f.page===36)||!(await getPrivateMedia(b.fileKey)).equals(bytes))throw Error('Verify CRM record');

const view=await loadSigningView(w,id);
console.log(view.status,view.signBoxPages,view.baseMinor+view.gstMinor,view.clientSignature===null);
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
