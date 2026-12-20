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
if(hash(bytes)!=='acdf105f6b1660297dc44be6ebbc64ddcdb47cb87fc979a1c615c901b864acf1')throw Error('Wrong file');
const [a]=await db.select().from(dealDocuments).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'draft'),eq(dealDocuments.reference,reference)));
if(!a||a.signFields.length!==2||hash(await getPrivateMedia(a.fileKey))!=='0a45337a6fe969e534d075a346b9def61e0d33568d7be9a6f41171c7000eb89e')throw Error('Version changed');
if(a.durationDays!==45||a.baseAmountMinor!==4200000||a.gstRatePct!==18||!a.signFields.some(f=>f.role==='client'&&f.page===36)||!a.brief.includes('Seven months'))throw Error('Check terms');
const prev=await pool.query("select status from deal_documents where workspace_id=$1 and id=$2",[w,a.sourceDocumentId]);
if(prev.rows[0]?.status!=='sent')throw Error('Previous agreement status changed');
const fileName='Shotlin-DigiDab-v2-Final.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Storage mismatch');
const [b]=await db.update(dealDocuments).set({fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,signFields:a.signFields.filter(f=>f.role==='client'),updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'draft'),eq(dealDocuments.fileKey,a.fileKey),eq(dealDocuments.updatedAt,a.updatedAt))).returning();
if(!b||!b.signFields.every(f=>f.page===36)||!(await getPrivateMedia(b.fileKey)).equals(bytes))throw Error('Verify CRM record');
const link=await createShareLink(w,'agreement',id,title,15);
const check=await resolveShare(link.token);
const view=await loadSigningView(w,id);
console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,verified:check?.targetId===id&&check.workspaceId===w&&view.status==='sent'&&view.hasFile&&view.signBoxPages.join(',')==='36'&&!view.clientSignature&&view.baseMinor+view.gstMinor===4956000}));
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
