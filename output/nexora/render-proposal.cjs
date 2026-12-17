const fs=require('node:fs'), path=require('node:path');
const [input,out,signature]=process.argv.slice(2);
if(!input||!out) throw Error('Provide brief.json and output prefix');
const a=path.resolve(__dirname,'../shotlin-crm-assistant/assets'), d=JSON.parse(fs.readFileSync(input,'utf8'));
const image=(f,m='image/png')=>'data:'+m+';base64,'+fs.readFileSync(f).toString('base64');
const raw=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const sub=d.mode==='subscription', buy=d.buyout!=null;
if(!['subscription','fixed'].includes(d.mode)||(!sub&&(!d.fixedRights||buy))||!d.modules.length||!d.client[0]||!d.provider[0]||typeof d.sample!=='boolean')throw Error('Check parties, mode, modules, rights and sample flag');
for(const x of [d.fee,d.advance,d.tax,d.target,d.maximum,d.retention,d.reviewDays,...(buy?[d.buyout]:[])])if(!Number.isFinite(x)||x<0)throw Error('Invalid amount or duration');
if(!d.fee||d.advance>d.fee||d.tax>100||d.maximum<d.target||!d.target||buy&&!d.buyout)throw Error('Check fee, split, tax and dates');
const net=x=>Math.round(x*100), tax=x=>Math.round(net(x)*d.tax/100), fmt=x=>(x/100).toLocaleString('en-IN',{maximumFractionDigits:2}), total=x=>fmt(net(x)+tax(x)), balance=(net(d.fee)-net(d.advance))/100;
if(tax(d.advance)+tax(balance)!==tax(d.fee))throw Error('Resolve instalment tax rounding before printing');
const head=(x)=>'<h3>'+raw(x)+'</h3>', para=x=>'<p>'+raw(x)+'</p>', box=(x,y)=>'<aside><b>'+raw(x)+'</b>'+raw(y)+'</aside>';
const pairs=arr=>arr.map(([x,y])=>head(x)+para(y)).join('');
const pages=[], page=(k,t,h)=>pages.push('<small>'+raw(k)+'</small><h2>'+raw(t)+'</h2>'+h);
const cols=(l,r)=>'<div class="row"><div class="col">'+l+'</div><div class="col">'+r+'</div></div>';
const party=ls=>'<b>'+raw(ls[0])+'</b><br>'+ls.slice(1).map(raw).join('<br>');
const price=(n,label)=>'<div><b>INR '+total(n)+'</b>'+label+'</div>';
if(!d.sample && !d.draft && /SAMPLE-|example\.com|fictional|to confirm|pending confirmation|TBD|Illustrative copy/i.test(JSON.stringify(d)))throw Error('Replace all illustrative data before final export');
if(signature && (d.sample||d.draft||!d.signedOn))throw Error('Signature requires a dated final copy');
const mode=sub?'Subscription':'Development';
const marker=d.sample?'SAMPLE / FOR DEMONSTRATION ONLY':d.draft?'DRAFT / FOR REVIEW':'PRIVATE AGREEMENT';
pages.push('<small>'+marker+'</small><h1>'+raw(d.project)+'<br><em>'+mode.toLowerCase()+' agreement</em></h1>'+head('Prepared for '+d.client[0])+
'<div class="row price">'+'<div><b>INR '+fmt(net(d.fee))+'</b>Fixed project fee + GST</div>' + price(d.fee,'Total including GST')+'</div>'+cols(party(d.provider),party(d.client))+box('Project overview',d.summary)+para('Prepared '+d.issued+' · Effective on the last signature.'));
const scopeTitles=['Website and salon workspaces','Booking, payments and WhatsApp','CRM and salon operations'];
for(let i=0;i<d.modules.length;i+=3)page('Scope / '+(1+i/3),scopeTitles[i/3],d.modules.slice(i,i+3).map(([x,y,z],j)=>head((i+j+1)+' / '+x)+para(y)+box('Acceptance test',z)).join(''));
const row=(t,x)=>'<tr><td>'+t+'</td><td>'+fmt(net(x))+'</td><td>'+fmt(tax(x))+'</td><td>'+total(x)+'</td></tr>';
page('Commercial terms / INR','Payments and GST','<table><tr><td>Payment</td><td>Base</td><td>GST '+d.tax+'%</td><td>Total</td></tr>'+row('50% at project kickoff',d.advance)+row('50% on accepted delivery',balance)+row(sub?'First month total':'Project total',d.fee)+(sub?row('Each renewal',d.fee):'')+(buy?row('Optional software purchase',d.buyout):'')+'</table>'+
box('How payments work',sub?'The two instalments fund the first live month. No additional setup fee applies. No renewal falls due during development or store approval.':'The two instalments together cover the agreed fixed project fee.')+
(sub?head('Renewal')+para('The first renewal is due one calendar month after the recorded go-live date. Renewals fall on the same numbered day each month, or the last day of a shorter month. They continue until cancellation'+(buy?' or full purchase payment':'')+'.'):'')+
head('Invoicing')+para('Shotlin issues applicable tax invoices. Changes in statutory tax rates adjust the tax component. Pay only through the designated business account or approved payment link. Additional charges require prior written approval.'));
page('Implementation','Delivery and acceptance',box('Target '+d.target+' days · Maximum '+d.maximum+' days','Delivery means a working build ready for testing. Count '+d.basis+' days from signature, cleared advance and receipt of the essential inputs. Documented client delays and approved changes extend the schedule by their actual impact.')+
pairs([['Client inputs',d.inputs],['Testing','Within '+d.reviewDays+' working days of delivery, the client confirms acceptance in writing or sends one consolidated list of reproducible defects. Shotlin corrects material in-scope blockers for retesting. Silence alone does not count as acceptance.'],['Release','After acceptance and cleared balance, Shotlin completes the agreed production setup. Both parties record the date the agreed workflows become available for business use. External approval times are outside the build period.'],['Scope and changes',d.limits+' Both parties must agree in writing on the cost, timing and acceptance criteria for additional work.'],['Support',d.support]]));
for(const x of d.extraPages||[])page(x.label,x.title,pairs(x.sections));
page('Rights and continuity','Software and client data',pairs([
['Software rights',sub?'Shotlin retains its software and source code. The client receives a non-exclusive right to operate the hosted platform for its business during paid service. Subscription payments alone transfer no code ownership.':d.fixedRights],
['Client data','As between the parties, the client retains its brand, accounts and business data, including user records and transactions generated in the application, subject to individual rights and applicable law.'],
...(sub?[['Cancellation','Either party may decline renewal in writing before the next due date. Paid service continues through the period unless validly suspended. Following notice of an undisputed missed renewal, Shotlin may pause ordinary access while preserving records, pending transactions and authenticated export.']]:[]),
['Closure and export','At exit, Shotlin provides a usable export of client data and reasonable transition assistance. Standard export is included and excludes software code. Exportable data remains available for '+d.retention+' calendar days after termination. After notice, Shotlin may delete or anonymise it subject to statutory retention.']
])+(buy?box('Optional purchase · INR '+total(d.buyout)+' including GST','The client may arrange a purchase later. Prior subscriptions are service fees and do not reduce the price unless agreed in writing. Clear undisputed arrears. Monthly fees stop on full purchase payment. Transferable project-specific rights pass after payment and a signed transfer record. Shotlin supplies usable source, assets, data and deployment notes on the agreed schedule. Reusable components remain with Shotlin under a perpetual worldwide royalty-free operating licence. Third-party licences continue. Future hosting and support require separate agreement.'):''));
page('General terms','Responsibilities and remedies',pairs(d.general.map(([title,text])=>[title,sub?text:text.replace('fees paid in the preceding six billing months or since commencement if shorter','fees paid under this project')])));
const sig=(ls,id)=>party(ls.slice(0,2))+'<div class="sign" id="'+id+'">'+(signature&&id==='provider'?'<img src="'+image(signature)+'">':'')+'</div>'+(signature&&id==='provider'?'Signed '+raw(d.signedOn||d.issued):'Signature and date');
page('Execution','Signatures and acceptance',para('Each signer confirms authority to act for the named party and accepts this agreement, including its scope, fees, delivery and ownership terms. The effective date is the date of the last signature.')+box('Payment summary','INR '+total(d.advance)+' at signing and INR '+total(balance)+' at acceptance, inclusive of GST.'+(sub?' Each monthly renewal is INR '+total(d.fee)+'.':'')+(buy?' Optional purchase is INR '+total(d.buyout)+'.':''))+cols(sig(d.client,'client'),sig(d.provider,'provider'))+head('Signing record')+para('For electronic signing, the accompanying acceptance record supplies the signer’s details and signing date. Each party keeps its completed copy.'));
let css=fs.readFileSync(path.join(a,'print.css'),'utf8');
for(const [name,start] of [['Display','bricolage'],['Body','geist'],['Serif','instrument']]){
 const f=fs.readdirSync(a).find(x=>x.startsWith(start)&&x.endsWith('woff2'));
 css+='@font-face{font-family:'+name+';src:url('+image(path.join(a,f),'font/woff2')+')}';
}
const proposal=d.kind==='proposal';
if(proposal){
 if(signature||!d.validUntil||!d.nextStep)throw Error('Use an unsigned proposal with validity and next step');
 const scope=pages.slice(1,1+Math.ceil(d.modules.length/3));
 const commercial=pages[scope.length+1];
 pages.length=0;
 pages.push('<small>'+ (d.sample?'Illustrative sample':d.draft?'Internal draft':'Commercial proposal')+'</small><h1>'+raw(d.project)+'<br><em>Project proposal</em></h1>'+head('Prepared for '+d.client[0])+para(d.summary)+'<div class="row price">'+'<div><b>INR '+fmt(net(d.fee))+'</b>Fixed project fee + GST</div>' + price(d.fee,'Total including GST')+'</div>'+cols(party(d.provider),party(d.client))+box('Proposed schedule','Estimated '+d.target+'–'+d.maximum+' '+d.basis+' days from kickoff through launch. Confirm the production date after the existing platform review.')+para('Issued '+d.issued+' · Valid until '+d.validUntil));
 pages.push(...scope);
 for(const x of d.extraPages||[]) page(x.label,x.title,pairs(x.sections));
 pages.push(commercial);
 page('Implementation','Delivery and next steps',pairs([['Inputs',d.inputs],['Testing and launch','On staging, Nexora has '+d.reviewDays+' working days to review the agreed tests and report reproducible issues. Shotlin corrects in-scope launch blockers, retests and coordinates the production release. The final instalment is due on accepted delivery and before the agreed production cutover.'],['Included support',d.support],['Scope boundaries',d.limits],['Handover',d.fixedRights]])+box('Next step',d.nextStep)+para('Commercial proposal only. Work begins under a separate agreement.'));
}
const html='<!doctype html><meta charset="utf-8"><title>'+raw(d.project)+'</title><style>'+css+'</style>'+pages.map((v,i)=>'<section class="'+(i?'':'cover')+'"><header><img src="'+image(path.join(a,'shotlin.png'))+'"><span>'+raw(d.reference)+' · '+mode+(proposal?' proposal':' agreement')+'</span></header><article>'+v+'</article><footer>shotlin.in · '+(proposal?'Confidential proposal':marker)+'<span>'+String(i+1).padStart(2,'0')+' / '+pages.length+'</span></footer></section>').join('');
fs.writeFileSync(out+'.html',html);
if(process.env.HTML_ONLY==='1')process.exit(0);
async function run(){
 const mod=['playwright','playwright-core'].map(n=>{try{return require(require.resolve(n,{paths:[process.cwd(),__dirname]}))}catch{return null}}).find(Boolean);
 if(!mod)throw Error('Print the generated HTML in Chrome or install Playwright and Chromium.');
 const browser=await mod.chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
 try{
 const p=await browser.newPage();await p.emulateMedia({media:'print'});await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
 const fields=await p.evaluate(()=>{
 const pages=[...document.querySelectorAll('section')];
 if([...document.images].some(i=>!i.naturalWidth))throw Error('Missing artwork');
 pages.forEach((s,i)=>{if(s.querySelector('article').getBoundingClientRect().bottom>s.querySelector('footer').getBoundingClientRect().top-6||s.scrollWidth>s.clientWidth)throw Error('Reflow page '+(i+1)+' before printing')});
 return [...document.querySelectorAll('.sign')].map(el=>{const r=el.getBoundingClientRect(),s=el.closest('section').getBoundingClientRect();return {id:el.id,role:el.id==='client'?'client':'developer',page:pages.length,x:(r.left-s.left)/s.width,y:(r.top-s.top)/s.height,w:r.width/s.width,h:r.height/s.height}});
 });
 fs.writeFileSync(out+'.fields.json',JSON.stringify(signature?fields.slice(0,1):fields,null,2));
 await p.pdf({path:out+'.pdf',preferCSSPageSize:true,printBackground:true});
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
