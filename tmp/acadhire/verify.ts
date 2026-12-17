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
const w='675988c3-1967-4531-ac99-6186410e84c4', title='AcadHire · Software Development Agreement', reference='SHOTLIN / ACADHIRE / DEVELOPMENT / V1.0';
const bytes=readFileSync(0);
if(createHash('sha256').update(bytes).digest('hex')!=='a9056a4bf9d174e504b79494735123873a691e69c1a3508f58b0c7013dd4811c')throw Error('PDF mismatch');
const owners=await pool.query("select user_id from workspace_members join users on users.id=user_id where workspace_id=$1 and role='owner' and users.name='Sayan'",[w]);
if(owners.rowCount!==1)throw Error('Verify workspace owner');
const result=await pool.query("select id,file_key,sign_fields,status from deal_documents where workspace_id=$1 and reference=$2 and title=$3 and kind='agreement'",[w,reference,title]);
const doc=result.rows[0];
if(result.rowCount!==1||doc.status!=='draft'||doc.sign_fields.length!==1||doc.sign_fields[0].role!=='client'||doc.sign_fields[0].page!==19)throw Error('Check draft');
const id=doc.id;
if((await pool.query("select id from share_links where workspace_id=$1 and target_id=$2",[w,id])).rowCount)throw Error('Existing link');
if(!(await getPrivateMedia(doc.file_key)).equals(bytes)){
const original=await putPrivateMedia({workspaceId:w,buffer:bytes,mimeType:'application/pdf',filename:'Shotlin-AcadHire-Agreement.pdf',optimize:false});
if(!(await getPrivateMedia(original.objectKey)).equals(bytes))throw Error('Verify original');
const rows=await db.update(dealDocuments).set({fileKey:original.objectKey,fileSize:original.sizeBytes,updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,w),eq(dealDocuments.fileKey,doc.file_key),eq(dealDocuments.status,'draft'))).returning({id:dealDocuments.id});
if(rows.length!==1)throw Error('Changed draft');
}
const check=await pool.query("select file_key from deal_documents where workspace_id=$1 and id=$2",[w,id]);
if(!(await getPrivateMedia(check.rows[0].file_key)).equals(bytes))throw Error('Verify file');
const link=await createShareLink(w,'agreement',id,title,15);
console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,id}));
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
