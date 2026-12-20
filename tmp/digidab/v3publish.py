import hashlib
s=open('tmp/digidab/stage.ts').read()
s=s.replace("import {createShareLink}","import {loadSigningView} from './src/server/services/deals/signing';\nimport {createShareLink,resolveShare}").replace("Agreement V2","Agreement V3").replace("V2.0","V3.0").replace("V1.0","V2.0").replace("deal-a35939f0-22bd-4c16-a511-367f1ab517bd","deal-9189f940-1bde-4772-b9dd-772442d378cf").replace("a1971c11fd3ef0863b19c71e91685ef2f9453769d1b39c5dcc9cb03615c68f91",hashlib.sha256(open('output/pdf/Shotlin-DigiDab-V3-Final.pdf','rb').read()).hexdigest()).replace("366ec63ec5d75d0deb8bb6b2f1adc0486925f40f51fcf2466280181b8dbf5852","1a8e3cd4321bafd2b2f96f1f227164dffff4bd7905c5f64d7c878e76f0a95cea").replace("['client','developer']","['client']").replace("30-day defect warranty from go-live.","Ten consolidated pre-launch revisions. Seven months of servicing including minor functions. Client funds OpenRouter. Major changes require an approved quote.").replace('Shotlin-DigiDab-Development-Agreement-V2.pdf','Shotlin-DigiDab-V3-Final.pdf')
s=s.replace('const clientId=',"""const prior=await pool.query("select id from deal_documents where workspace_id=$1 and id='deal-a35939f0-22bd-4c16-a511-367f1ab517bd' and status='sent' and client_id=$2",[w,a.rows[0].client_id]);
if(prior.rowCount!==1)throw Error('Prior version changed');
const clientId=""")
s=s.replace('console.log(JSON.stringify({id,fields:check.rows[0].sign_fields.length,verified:true}));',"""const link=await createShareLink(w,'agreement',id,title,15);
const r=await resolveShare(link.token);
const v=await loadSigningView(w,id);
console.log(JSON.stringify({id,url:'https://crm.shotlin.in/s/'+link.token,expires:link.expiresAt,verified:r?.targetId===id&&r.workspaceId===w&&v.reference===reference&&v.status==='sent'&&v.hasFile&&v.signBoxPages.join(',')==='36'&&!v.clientSignature&&v.baseMinor+v.gstMinor===4956000}));""")
open('tmp/digidab/v3publish.ts','w').write(s)
