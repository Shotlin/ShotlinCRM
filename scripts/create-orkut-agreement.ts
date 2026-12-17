import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {db,pool} from '../src/server/db/client';
import {clients} from '../src/server/db/schema';
import {createDeal,dealInputSchema,attachDealFile,saveSignFields} from '../src/server/services/deals/store';
import {createShareLink} from '../src/server/services/share/store';
async function run(){
 const workspaceId='675988c3-1967-4531-ac99-6186410e84c4',clientId=`client-${randomUUID()}`;
 await db.insert(clients).values({id:clientId,workspaceId,name:'Sumeet Kumar',company:'Orkut Mobile Accessories',phone:'+919876415082',email:'sumitgoyal98764@gmail.com',city:'Barnala',notes:'Shop no. 3, KV Complex back side, Handiay Bazaar, Barnala, Punjab 148101. Udyam UDYAM-PB-02-0025814. Contact and registered address require confirmation.'});
 const id=await createDeal(workspaceId,dealInputSchema.parse({clientId,kind:'agreement',title:'Orkut Mobile Accessories subscription agreement',reference:'ORKUT-2026-12-17',baseRupees:3000,gstRatePct:18,brief:'Draft for review. Advance pending. Rider app conditional.',milestones:[]}));
 await attachDealFile(workspaceId,id,readFileSync('/opt/shotlin-crm/import-pdfs/orkut.pdf'),'Orkut-agreement.pdf');
 await saveSignFields(workspaceId,id,[{id:'client',role:'client',page:8,x:.09032,y:.42878,w:.3779,h:.1235}]);
 const link=await createShareLink(workspaceId,'agreement',id,'Orkut draft agreement',30);
 console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt}));
}
run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>pool.end());
