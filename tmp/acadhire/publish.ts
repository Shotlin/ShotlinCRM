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
const dup=await pool.query("select id from deal_documents where workspace_id=$1 and concat_ws(' ',title,reference) ~* 'acad[ -]?hire' union all select id from clients where workspace_id=$1 and concat_ws(' ',name,company) ~* 'acad[ -]?hire'",[w]);
if(dup.rowCount)throw Error('Check existing records');
const clientId='client-'+randomUUID();
const input=dealInputSchema.parse({kind:'agreement',clientId,title,reference,baseRupees:65000,gstRatePct:18,issuedOn:'2026-12-17',durationDays:126,brief:'AcadHire faculty recruitment marketplace. 18 weeks from effective kickoff. Verify client particulars and dates before execution. Original draft wording retained.',milestones:[{title:'Advance / kickoff',trigger:'On execution before kickoff',amountRupees:21450},{title:'Working staging delivery',trigger:'Clause 2.3',amountRupees:20800},{title:'Production go-live',trigger:'Clause 2.4',amountRupees:22750}]});
await applyCrmAction(w,owners.rows[0].user_id,crmActionSchema.parse({type:'client.create',payload:{client:{id:clientId,name:'AcadHire',company:'AcadHire',email:'',phone:'',city:'',notes:'Project name only. Legal name, signatory and billing details pending verification.',createdAt:new Date().toISOString()}}}));
const id=await createDeal(w,input);
await attachDealFile(w,id,bytes,'Shotlin-AcadHire-Agreement.pdf');
const fields=[{"id": "client", "role": "client", "page": 19, "x": 0.07899159663865546, "y": 0.5114251781472684, "w": 0.40336134453781514, "h": 0.12351543942992874}];
await saveSignFields(w,id,fields);
const {rows:[doc]}=await pool.query('select file_key,sign_fields,status from deal_documents where workspace_id=$1 and id=$2',[w,id]);
if(doc.status!=='draft'||doc.sign_fields[0].page!==19||!(await getPrivateMedia(doc.file_key)).equals(bytes))throw Error('Verify upload');
const link=await createShareLink(w,'agreement',id,title,15);
console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,id}));
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1}).finally(()=>pool.end());
