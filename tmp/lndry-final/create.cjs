const fs=require('node:fs'), path=require('node:path');
const image=(f,m='image/png')=>'data:'+m+';base64,'+fs.readFileSync(f).toString('base64');
const raw=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const head=(x)=>'<h3>'+raw(x)+'</h3>', para=x=>'<p>'+raw(x)+'</p>', box=(x,y)=>'<aside><b>'+raw(x)+'</b>'+raw(y)+'</aside>';
const pairs=arr=>arr.map(([x,y])=>head(x)+para(y)).join('');
const pages=[], page=(k,t,h)=>pages.push('<small>'+raw(k)+'</small><h2>'+raw(t)+'</h2>'+h);
const cols=(l,r)=>'<div class="row"><div class="col">'+l+'</div><div class="col">'+r+'</div></div>';
const party=ls=>'<b>'+raw(ls[0])+'</b><br>'+ls.slice(1).map(raw).join('<br>');
const a=process.env.HOME+'/.codex/skills/shotlin-agreement/assets', out='handover', signature=process.argv.includes('signed')?'../../output/orkut/signature.png':null;
const d={project:'LNDRY | Source Code Handover Agreement',reference:'LNDRY · 21 DEC 2026'},mode='Handover',marker='CONFIDENTIAL';
const name='LNDRY Care Technologies Private Limited',studio='Shotlin Digital Product Studio',amt=process.argv[2]||'26,020';
const orig=fs.readFileSync('orig','utf8').split('\f'), clauses={};
for(const pg of orig.slice(1,7)){
 const t=pg.split('Shotlin Digital Product Studio • GSTIN')[0],m=[...t.matchAll(/^(\d\.\d) (.+)$/gm)];
 m.forEach((x,i)=>{
 const body=t.slice(x.index+x[0].length,m[i+1]?.index).split('\n5. Deferred')[0].trim().replace(/\s+/g,' ')
 .replaceAll('LNDRY Care Technology Pvt. Ltd.',name).replaceAll('Anmol Kumar, Founder & CEO','Anmol Kumar, Director and Founder & CEO')
 .replace('Phase 1 Project Development Agreement','Project Development Agreement, Version 3.0,').replaceAll('Phase 1 ','')
 .replace('deferred Phase 2 proprietary','proprietary').replaceAll('GitHub ','')
 .replace('the delivered platform described in Schedule A','completion of all agreed development phases and delivery of the platform described in Schedule A')
 .replace('an agreed deferred item','a separate publishing dependency outside the completed development phases')
 .replace('by repository name, branch, tag or commit hash','by version tag or commit identifier')
 .replace('26,020',amt).replace('Twenty-Six Thousand and Twenty',amt==='26,020'?'Twenty-Six Thousand and Twenty':'Twenty-Six Thousand and Two');
 clauses[x[1]]=[x[1]+'   '+x[2],body];
 });
}
clauses['1.5'][0]='1.5   Completion of all development phases';
const part=(n,start,end)=>pairs(Array.from({length:end-start+1},(_,i)=>clauses[n+'.'+(start+i)]));
const table=rows=>'<table>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+raw(c)+'</td>').join('')+'</tr>').join('')+'</table>';
pages.push('<small>LNDRY Marketplace · All development phases complete</small><h1>Source code handover<br><em>Licensing, conditional ownership transfer &amp; maintenance</em></h1>'+head('Supplemental agreement  ·  21 December 2026')+
'<div class="row price"><div>FINAL BALANCE DUE<b>₹'+amt+'</b>On client signature</div><div>PROJECT VALUE<b>₹59,000</b>Including GST</div><div>MAINTENANCE<b>6 months</b>21 Dec 2026 – 20 Jun 2027</div></div>'+
cols(party([studio,'Sayan Mondal · Proprietor','Developer / Assignor','','Ground Floor, Old No. 39374, Holding 379/N, Banipur Palpara Ward 13, S.N. Dey Road, Habra, North 24 Parganas, West Bengal 743233, India.','','GSTIN  19HATPM4170H1Z1','+91 97758 45587','sayan@opslin.com']),party([name,'Anmol Kumar · Director, Founder & CEO','Client / Assignee','','Principal place of business','Unit 301, Floor 3 / Shaft 1, Tower H, Brahma Sky City, Dhanori, Pune, Maharashtra 411015, India.','','GSTIN  27AAGCL9494E1Z1','+91 98101 46061']))+
box('Development complete · Final payment outstanding','The original fee of ₹50,000 plus ₹9,000 GST (18%) totals ₹59,000. Payments total ₹32,980 (first milestone ₹12,980 and second payment ₹20,000). The remaining ₹'+amt+' is payable immediately upon client signature. Assignment requires both signatures and full cleared settlement.')+
para('This agreement supplements the Project Development Agreement, Version 3.0, dated 12 June 2026. Section 5 covers initial iOS submission at no service charge, without expiry, once LNDRY obtains its Apple Developer account.'));
page('01 / Payment and acceptance','Final dues and effect of signing',part(1,1,5));
page('02 / Intellectual property','Conditional assignment and licensing',part(2,1,5));
page('03 / Schedule A · Completed scope','Deliverables and handover',para('All development phases, including Phase 1 and Phase 2, are complete. The Android apps have been uploaded to Google Play. Rider functionality is integrated into the vendor app. Section 5 covers initial iOS publication for both apps.')+table([
['Delivered component','Scope and handover materials'],
['A1 · Customer app / Flutter for Android & iOS','Login, service selection, pickup scheduling, order tracking, payments, order history and reviews. Includes project-specific source and build configuration for both platforms.'],
['A2 · Vendor and rider app / Flutter for Android & iOS','One combined vendor and rider codebase covering order acceptance and processing, pickup and delivery status, implemented delivery functions, vendor capacity, performance and earnings.'],
['A3 · Website / Next.js','Marketing, customer booking, partner onboarding and applicable lead and waitlist forms, with project-specific source and build instructions.'],
['A4 · Master admin dashboard / React','Vendor, customer and order administration, operational visibility, reporting and analytics, with project-specific web source.'],
['A5 · Backend, API and database','LNDRY-specific backend API source, integration code, schema, migrations and available API, build and deployment documentation. Third-party services retain their ownership and licences.']])+part(3,1,2));
page('04 / Maintenance conditions','Six months of bug maintenance',box('21 December 2026 through 20 June 2027 · India time, inclusive','Support starts on the stated date. Later publication, code transfer, late payment or inactivity does not extend the term unless both Parties agree in writing.')+part(4,1,4));
page('04–05 / Support and publication','Support exclusions and App Store',part(4,5,5)+head('5.   Initial iOS publication after client enrolment')+part(5,1,4));
page('06 / Operational responsibilities','Security, risk and disputes',part(6,1,6));
page('07 / Schedule B · Execution and handover','Signatures and transfer record',para('Each Party agrees to the payment undertaking, conditional assignment, revised maintenance window and App Store terms. Signing alone does not confirm payment clearance or technical transfer.')+
cols(party([studio,'Sayan Mondal · Proprietor / Assignor'])+'<div class="sign" id="provider">'+(signature?'<img src="'+image(signature)+'">':'')+'</div>'+(signature?'Signed on 21 December 2026':'Developer signature and date'),party([name,'Anmol Kumar · Authorised signatory'])+'<div class="sign" id="client"></div>Client signature / seal · Date __________')+
head('B.1   Payment and source-code transfer record')+para('Both Parties complete and confirm this record separately when the handover takes place.')+
table([['Item','Confirmation at handover'],['Balance / clearance date','₹'+amt+'   /   _______________________________'],['Receipt / bank reference','_____________________________________________'],['Baseline tag or commit ID','_____________________________________________'],['Archive / documentation receipt','_____________________________________________'],['Defects, if any','_____________________________________________']])+
'<div class="row end"><span>Developer handover confirmation / date</span><span>Client receipt confirmation / date</span></div>');

let css=fs.readFileSync(path.join(a,'print.css'),'utf8');
for(const [name,start] of [['Display','bricolage'],['Body','geist'],['Serif','instrument']]){
 const f=fs.readdirSync(a).find(x=>x.startsWith(start)&&x.endsWith('woff2'));
 css+='@font-face{font-family:'+name+';src:url('+image(path.join(a,f),'font/woff2')+')}';
}
css+='section:last-child{break-after:auto}h1{font-size:39pt}h2{font-size:26pt;margin-bottom:14pt}h3{font-size:14pt;margin:12pt 0 5pt}p{margin-bottom:7pt}header img{height:34pt;object-fit:contain}article{display:flow-root;font-size:10.4pt;line-height:1.4}td{padding:7pt}td:first-child{width:32%}.col{font-size:9.8pt}.price{margin:16pt 0}.sign{height:132pt}.sign img{width:214pt;max-height:128pt;mix-blend-mode:multiply}.end{margin-top:44pt;font-size:9pt}.end span{width:47%;border-top:1px solid #999;padding-top:6pt}.compact article{font-size:10pt;line-height:1.31}.compact h3{margin-top:9pt}.compact h2{font-size:24pt}.compact td{font-size:9.6pt;padding:6pt}';
const html='<!doctype html><meta charset="utf-8"><title>'+raw(d.project)+'</title><style>'+css+'</style>'+pages.map((v,i)=>'<section class="'+(i?'':'cover')+'"><header><img src="'+image(path.join(a,'shotlin.png'))+'"><span>'+raw(d.reference)+' · '+mode+' agreement</span></header><article>'+v+'</article><footer>Shotlin · '+marker+' · Client initials ______ · Developer initials ______'+'<span>'+String(i+1).padStart(2,'0')+' / '+pages.length+'</span></footer></section>').join('');

if(process.env.HTML_ONLY==='1')process.exit(0);
async function run(){
 const mod=['playwright','playwright-core'].map(n=>{try{return require(require.resolve(n,{paths:[process.cwd(),__dirname]}))}catch{return null}}).find(Boolean);
 if(!mod)throw Error('Print the generated HTML in Chrome or install Playwright and Chromium.');
 const browser=await mod.chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
 try{
 const p=await browser.newPage();p.on("console",msg=>console.log(msg.text()));await p.emulateMedia({media:'print'});await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
 const fields=await p.evaluate(()=>{
 const pages=[...document.querySelectorAll('section')];
 if([...document.images].some(i=>!i.naturalWidth))throw Error('Missing artwork');
 pages.forEach((s,i)=>{const gap=()=>s.querySelector('footer').getBoundingClientRect().top-s.querySelector('article').getBoundingClientRect().bottom;if(gap()<12)s.classList.add('compact');s.dataset.gap=gap();});
 console.log('gaps',pages.map(s=>s.dataset.gap));
 pages.forEach((s,i)=>{if(s.querySelector('article').getBoundingClientRect().bottom>s.querySelector('footer').getBoundingClientRect().top-6||s.scrollWidth>s.clientWidth)throw Error('Reflow page '+(i+1)+' before printing')});
 return [...document.querySelectorAll('.sign')].map(el=>{const r=el.getBoundingClientRect(),s=el.closest('section').getBoundingClientRect();return {id:el.id,role:el.id==='client'?'client':'developer',page:pages.length,x:(r.left-s.left)/s.width,y:(r.top-s.top)/s.height,w:r.width/s.width,h:r.height/s.height}});
 });
 fs.writeFileSync(out+'.fields.json',JSON.stringify(signature?fields.slice(1):fields,null,2));
 await p.pdf({path:out+'.pdf',preferCSSPageSize:true,printBackground:true});
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
