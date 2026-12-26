import {pool,db} from './src/server/db/client'
import {shareLinks,documentSignatures,projects,projectMilestones,dealDocuments} from './src/server/db/schema'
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
const bytes=readFileSync(0),filename='Shotlin-LNDRY-Final-Handover-R7.pdf'
assert.equal(createHash('sha256').update(bytes).digest('hex'),'0f14980b692f7ff8bd513dfa4b2816811640866fc458e0d44e8631b6922c7e0a')
const client=await pool.query('select company,phone from clients where workspace_id=$1 and id=$2',[workspaceId,clientId])
assert.match(client.rows[0].company,/LNDRY Care/i)
assert.equal(client.rows[0].phone.replace(/\D/g,''),'919810146061')
const title='LNDRY Marketplace',brief='LNDRY Care Technologies Private Limited · GSTIN 27AAGCL9494E1Z1 · Anmol Kumar, Director. All development phases delivered. ₹59,000 including GST. ₹32,980 received per handover agreement. ₹26,020 due upon signature. Release source code and ownership only after execution and confirmed full settlement.'
const dueAt=new Date('2026-12-21T12:00:00+05:30')
const id='deal-0530b114-11f0-4a69-8060-207ab77177c4'
const [project]=await db.select().from(projects).where(eq(projects.id,pid))
assert.equal(project.completionDocumentId,id)
const tokenHash='21613df155118fdb7f2970c49fe305ae19a47ab9903a09eedd3bbfc7d026b85b'
const fields=[
  {
    "id": "client",
    "role": "client",
    "page": 26,
    "x": 0.5317590057707837,
    "y": 0.3167571329157968,
    "w": 0.37791739704173477,
    "h": 0.15677105080027837
  }
]
const [doc]=await db.select().from(dealDocuments).where(eq(dealDocuments.id,id))
assert.equal(doc.status,'sent')
assert.equal(doc.workspaceId,workspaceId)
assert.equal(doc.clientId,clientId)
assert.equal(doc.companySignedBy,'Sayan Mondal')
assert.equal(doc.baseAmountMinor,5000000)
assert.equal(doc.gstRatePct,18)
assert.equal(createHash('sha256').update(await getPrivateMedia(doc.fileKey!)).digest('hex'),'bacd2363ce329960cdada09d9333743dab90349988b70a77c89a34dfc6302dee')
const file=await putPrivateMedia({workspaceId,buffer:bytes,mimeType:'application/pdf',filename,optimize:false})
assert((await getPrivateMedia(file.objectKey)).equals(bytes))
await db.transaction(async tx=>{
const [live]=await tx.select().from(dealDocuments).where(eq(dealDocuments.id,id)).for('update')
assert.equal(live.status,'sent')
assert.equal(live.fileKey,doc.fileKey)
assert.equal(live.signedOn,null)
assert.equal((await tx.select().from(documentSignatures).where(eq(documentSignatures.documentId,id))).length,0)
const [link]=await tx.select().from(shareLinks).where(eq(shareLinks.tokenHash,tokenHash)).for('update')
assert(link && link.workspaceId===workspaceId && link.targetId===id && !link.revokedAt && link.expiresAt>new Date())
const [updated]=await tx.update(dealDocuments).set({fileKey:file.objectKey,fileSize:file.sizeBytes,fileName:filename,signFields:fields,reference:'LNDRY · Final handover R7 · 22 Dec 2026',issuedOn:new Date(),companySignedAt:new Date(),updatedAt:new Date()}).where(and(eq(dealDocuments.id,id),eq(dealDocuments.workspaceId,workspaceId),eq(dealDocuments.status,'sent'),eq(dealDocuments.fileKey,doc.fileKey!))).returning()
assert.equal(updated.signFields[0].page,26)
})
const view=await loadSigningView(workspaceId,id)
console.log(view?.status,view?.signBoxPages,view?.reference,view?.clientSignature===null)
}
run().catch(e=>{console.error(e.code||e.message.slice(0,90),e.stack?.split('\n').filter((l:string)=>l.includes('replace.ts')).slice(-2));process.exitCode=1}).finally(()=>pool.end())
