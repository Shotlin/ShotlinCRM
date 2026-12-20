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
const w='675988c3-1967-4531-ac99-6186410e84c4', title='Shotlin DigiDab Development Agreement V4.1', reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V4.0';
const bytes=readFileSync(0);


const id='deal-d7a6ba6a-66dd-4f0c-96d8-a63a1ac39c89';
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
if(hash(bytes)!=='bf4658c584f7e14677d8683b5f1f69d88eacf6eb4312731ef399e107d8be3898')throw Error('Wrong file');
const [a]=await db.select().from(dealDocuments).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'sent'),eq(dealDocuments.reference,reference)));
if(!a||a.signFields.length!==1||hash(await getPrivateMedia(a.fileKey))!=='4bb230d8754673a480891db09947b91d542d4a3ba5d53e3e84dbd808b2847bfe')throw Error('Version changed');
if(a.durationDays!==45||a.baseAmountMinor!==4200000||a.gstRatePct!==18||!a.signFields.some(f=>f.role==='client'&&f.page===36)||!a.brief.includes('Seven months'))throw Error('Check terms');
const prev=await pool.query("select status from deal_documents where workspace_id=$1 and id=$2",[w,a.sourceDocumentId]);
if(prev.rows[0]?.status!=='sent')throw Error('Previous agreement status changed');
const fileName='Shotlin-DigiDab-V4.1-Final.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Storage mismatch');
const [b]=await db.update(dealDocuments).set({title,reference:reference.replace('V4.0','V4.1'),brief:a.brief+' Checklist F7-F12 allocates all 5 major features and 6 integrations. P2 scale items optional.',fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,signFields:a.signFields.filter(f=>f.role==='client').map(f=>({...f,page:42})),updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.status,'sent'),eq(dealDocuments.fileKey,a.fileKey),eq(dealDocuments.updatedAt,a.updatedAt))).returning();
if(!b||!b.signFields.every(f=>f.page===42)||!(await getPrivateMedia(b.fileKey)).equals(bytes))throw Error('Verify CRM record');

const view=await loadSigningView(w,id);
console.log(view.status,view.signBoxPages,view.baseMinor+view.gstMinor,view.clientSignature===null);
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
