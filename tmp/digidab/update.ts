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

const w='675988c3-1967-4531-ac99-6186410e84c4',id='deal-a35939f0-22bd-4c16-a511-367f1ab517bd';
const bytes=readFileSync(0);
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
if(hash(bytes)!=='366ec63ec5d75d0deb8bb6b2f1adc0486925f40f51fcf2466280181b8dbf5852')throw Error('Wrong revision');
const check=await pool.query("select file_key,sign_fields from deal_documents where workspace_id=$1 and id=$2 and status='sent' and title='Shotlin DigiDab Development Agreement' and reference='SHOTLIN / DIGIDAB / DEVELOPMENT / V1.0'",[w,id]);
if(check.rowCount!==1||check.rows[0].sign_fields[0].page!==30)throw Error('Check signature status');
const old=check.rows[0].file_key;
if(hash(await getPrivateMedia(old))!=='7515f052c76a98fbcebfaa46c7e28fce59fb275bab61a4421b1e09951a7505ff')throw Error('Previous agreement differs');
const fileName='Shotlin-DigiDab-Development-Agreement-Updated.pdf';
const file=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:fileName,optimize:false});
if(!(await getPrivateMedia(file.objectKey)).equals(bytes))throw Error('Check stored bytes');
const result=await db.update(dealDocuments).set({fileKey:file.objectKey,fileName,fileSize:file.sizeBytes,updatedAt:new Date(),signFields:[{"id": "client", "role": "client", "page": 30, "x": 0.09243697478991597, "y": 0.4251781472684085, "w": 0.3865546218487395, "h": 0.06532066508313539}]}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.fileKey,old),eq(dealDocuments.status,'sent'))).returning({id:dealDocuments.id,status:dealDocuments.status});
console.log(result);
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
