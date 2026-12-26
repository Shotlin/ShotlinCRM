import {pool,db} from './src/server/db/client'
import {projects,projectMilestones,dealDocuments} from './src/server/db/schema'
import {and,eq} from 'drizzle-orm'
import {createProjectCompletionDocument,saveSignFields} from './src/server/services/deals/store'
import {loadSigningView} from './src/server/services/deals/signing'
import {createShareLink} from './src/server/services/share/store'
import {getPrivateMedia,putPrivateMedia} from './src/server/storage'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
async function run(){
const workspaceId='675988c3-1967-4531-ac99-6186410e84c4',clientId='client-legacy-lndry',pid='project-lndry-marketplace-20260612'
const bytes=readFileSync(0),filename='Shotlin-LNDRY-Source-Code-Handover-Agreement.pdf'
assert.equal(createHash('sha256').update(bytes).digest('hex'),'cbdeaf6a04a1a4c7b54a95853120b59486a6b2d13503efe32790d2817d65f32a')
const client=await pool.query('select company,phone from clients where workspace_id=$1 and id=$2',[workspaceId,clientId])
assert.match(client.rows[0].company,/LNDRY Care/i)
assert.equal(client.rows[0].phone.replace(/\D/g,''),'919810146061')
const title='LNDRY Marketplace',brief='LNDRY Care Technologies Private Limited · GSTIN 27AAGCL9494E1Z1 · Anmol Kumar, Director. All development phases delivered. ₹59,000 including GST. ₹32,980 received per handover agreement. ₹26,020 due upon signature. Release source code and ownership only after execution and confirmed full settlement.'
const dueAt=new Date('2026-12-21T12:00:00+05:30')
const id='deal-0530b114-11f0-4a69-8060-207ab77177c4'
const [project]=await db.select().from(projects).where(eq(projects.id,pid))
assert.equal(project.completionDocumentId,id)
const fields=[
  {
    "id": "client",
    "role": "client",
    "page": 8,
    "x": 0.5317590057707837,
    "y": 0.2951009046624913,
    "w": 0.37791739704173477,
    "h": 0.15677105080027837
  }
]

const [doc]=await db.select().from(dealDocuments).where(eq(dealDocuments.id,id))
assert.equal(doc.status,'draft')
assert.equal(doc.clientId,clientId)
assert.deepEqual(doc.signFields,fields)
assert.equal(doc.workspaceId,workspaceId)
const stored=await putPrivateMedia({workspaceId,buffer:bytes,mimeType:'application/pdf',filename,optimize:false})
assert((await getPrivateMedia(stored.objectKey)).equals(bytes))
const label=title+' · Final delivery and source code handover'
await db.update(dealDocuments).set({fileKey:stored.objectKey,fileSize:stored.sizeBytes,title:label,reference:'LNDRY · Final handover · 21 Dec 2026',companySignedBy:'Sayan Mondal',companySignedAt:new Date(),updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,workspaceId),eq(dealDocuments.status,'draft')))
const view=await loadSigningView(workspaceId,id)
assert.equal(view!.baseMinor+view!.gstMinor,5900000)
assert.deepEqual(view!.signBoxPages,[8])
const link=await createShareLink(workspaceId,'agreement',id,label,30)
console.log(JSON.stringify({url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,id}))
}
run().catch(e=>{console.error(e.code||e.message.slice(0,150),e.stack?.split('\n').filter((l:string)=>l.includes('register')).slice(-2));process.exitCode=1}).finally(()=>pool.end())
