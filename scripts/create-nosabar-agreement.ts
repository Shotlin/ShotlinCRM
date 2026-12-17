import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { db, pool } from '../src/server/db/client';
import { clients } from '../src/server/db/schema';
import { createDeal, dealInputSchema, attachDealFile, saveSignFields } from '../src/server/services/deals/store';
import { createShareLink } from '../src/server/services/share/store';

async function main() {
  const workspaceId = '675988c3-1967-4531-ac99-6186410e84c4';
  const clientId = `client-${randomUUID()}`;
  await db.insert(clients).values({id:clientId, workspaceId, name:'Ajay Sharma', company:'NEAR CARE MART / Nosabar', notes:'Punjab 144409. Full registered address and billing contacts to be confirmed.'});
  const id = await createDeal(workspaceId, dealInputSchema.parse({clientId, kind:'agreement', title:'Nosabar platform subscription agreement', reference:'NOSABAR-2026-12-16', baseRupees:5000, gstRatePct:18, issuedOn:'2026-12-16', brief:'Monthly subscription. Client details pending confirmation.', milestones:[]}));
  await attachDealFile(workspaceId,id,readFileSync('/opt/shotlin-crm/import-pdfs/nosabar-agreement.pdf'),'Shotlin-Nosabar-agreement.pdf');
  await saveSignFields(workspaceId,id,[{id:'client-signature',role:'client',page:14,x:56/595.276,y:438/841.89,w:220/595.276,h:62/841.89}]);
  const share=await createShareLink(workspaceId,'agreement',id,'Nosabar agreement',30);
  console.log(JSON.stringify({id,url:`https://crm.shotlin.in/s/${share.token}?preview=shotlin-2`,expires:share.expiresAt}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>pool.end());
