import {listShareLinks,revokeShareLink} from './src/server/services/share/store';
import {pool} from './src/server/db/client';
const w='675988c3-1967-4531-ac99-6186410e84c4';
const ids=["deal-c67b876f-d196-4587-8502-93647302ce86", "deal-d7a6ba6a-66dd-4f0c-96d8-a63a1ac39c89"];
async function main(){
const active=async(id:string)=>(await listShareLinks(w,id)).filter(x=>!x.revoked&&!x.expired);
const rows=await pool.query("select id from deal_documents where workspace_id=$1 and id=any($2) and title ilike '%DigiDab%' and status='sent'",[w,ids]);
const sets=await Promise.all(ids.map(active));
if(rows.rowCount!==2||sets.some(a=>a.length!==1))throw Error('Status changed');
for(const a of sets.slice(0,1))await revokeShareLink(w,a[0].id);
console.log('Active V3 V4', (await Promise.all(ids.map(active))).map(x=>x.length));
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>pool.end().then(()=>process.exit(process.exitCode||0)));
