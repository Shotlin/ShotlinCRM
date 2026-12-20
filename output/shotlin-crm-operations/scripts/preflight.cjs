#!/usr/bin/env node
// Offline decision check. Never issues documents or records money.
'use strict';
const fs=require('node:fs');
function check(x){
 const requireThat=(c,msg)=>{if(!c)throw new Error(msg)};
 const pos=n=>Number.isSafeInteger(n)&&n>0;
 const sum=(a,b)=>{requireThat(Number.isSafeInteger(a+b),'Unsafe amount');return a+b};
 requireThat(x&&x.input&&x.input.project&&x.input.customer,'Provide the input wrapper and billing facts');
 const {customer:c,lines,docType,projectTaxableMinor:base,advanceTaxableMinor:advance,taxRatePct:rate}=x.input;
 requireThat(['advance','regular','final'].includes(docType),'Unknown document');
 requireThat(x.input.clientId&&x.input.project?.name&&x.input.project.reference&&x.input.issuedAt&&x.input.sac,'Identify client, service, reference, date and SAC');
 requireThat([c.name,c.address,c.cityStatePin,c.placeOfSupply].every(v=>typeof v==='string'&&v.trim()&&!/pending|unknown|to confirm|TBD/i.test(v))&&/^\d\d$/.test(c.stateCode),'Missing billing details');
 if(c.gstin){
  requireThat(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z\d]$/.test(c.gstin)&&c.gstin.startsWith(c.stateCode),'Check GSTIN and supply state');
  const n=[...c.gstin.slice(0,14)].reduce((s,v,i)=>{const p=parseInt(v,36)*(1+i%2);return s+Math.floor(p/36)+p%36},0);
  requireThat(parseInt(c.gstin[14],36)===(36-n%36)%36,'GSTIN checksum failed');
 }else requireThat(x.unregisteredConfirmed===true,'Confirm registration status');
 requireThat(Number.isFinite(Date.parse(x.input.issuedAt))&&/^\d{4,8}$/.test(x.input.sac),'Check invoice date and SAC');
 requireThat(Number.isInteger(rate)&&rate>=0&&rate<=28&&Array.isArray(lines)&&lines.length>0&&lines.length<=20,'Check tax rate and lines');
 const taxable=lines.reduce((s,l)=>{requireThat(l.description&&pos(l.qty)&&pos(l.unitPriceMinor),'Invalid line');return sum(s,l.qty*l.unitPriceMinor)},0);
 if(docType!=='regular'){
  requireThat(pos(base)&&Number.isSafeInteger(advance)&&advance>=0&&advance<=base,'Check project and advance');
  requireThat(taxable===(docType==='advance'?advance:base-advance),'Line amount differs from agreed milestone');
  if(docType==='final'&&advance)requireThat(x.input.project.advanceRef,'Link the advance to credit');
 }
 requireThat(x.existingMatch===false,'Reconcile matching invoices or payments first');
 requireThat(Number.isSafeInteger(taxable*rate),'Unsafe tax arithmetic');
 const half=c.stateCode==='19',tax=half?2*Math.round(taxable*rate/200):Math.round(taxable*rate/100);
 const raw=sum(taxable,tax),gross=docType==='advance'&&x.input.project.roundAdvanceToRupee!==true?raw:100*Math.round(raw/100);
 requireThat(gross===x.expectedGrossMinor,'Reconcile rounded gross with CRM and agreement');
 const paid=x.receivedMinor;
 requireThat(Number.isSafeInteger(paid)&&paid>=0&&paid<=gross,'Check received amount');
 if(paid){
  const date=x.receivedOn;
  requireThat(x.ownerConfirmed===true&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date&&date<=new Date(Date.now()+19800000).toISOString().slice(0,10),'Confirm actual receipt and its date');
 }
 return {mode:'offline check only',taxableMinor:taxable,taxMinor:tax,grossMinor:gross,roundOffMinor:gross-raw,openMinor:gross-paid,expectedSeries:docType==='advance'?(paid===gross?'ADV':'REF'):'INV on issue',holdReminder:x.contactVerified!==true||paid>=gross||x.dueNow!==true||x.disputed!==false||x.optOut!==false||x.recentReminder!==false||x.ownerReportPending!==false};
}
if(require.main===module){try{console.log(JSON.stringify(check(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))),null,2))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={check};
