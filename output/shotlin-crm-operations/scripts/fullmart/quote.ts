import {readFileSync,writeFileSync} from 'node:fs';
import {quote,MODULES} from './pricing';
import {renderProposal} from './render';
async function main() {
  const [input, output] = process.argv.slice(2);
  if (!input || !output?.endsWith('.pdf')) throw Error('Supply input.json and a new output.pdf');
  const x = JSON.parse(readFileSync(input,'utf8'));
  const ok = (v: unknown,len: number) => typeof v==='string' && v.trim().length>0 && v.length<=len;
  if (!ok(x.client,60) || !['single','multi'].includes(x.vendor) ||
      !Array.isArray(x.modules) || !x.modules.length || !x.modules.every((m:any)=>MODULES.includes(m)) ||
      (x.business!==undefined&&!ok(x.business,110)) ||
      (x.custom!==undefined&&(!Array.isArray(x.custom)||x.custom.length>8||x.custom.some((s:string)=>!ok(s,220)))) ||
      Object.keys(x).some(k=>!['vendor','client','business','custom','modules','date'].includes(k)))
    throw Error('Check fields, text limits, vendor and module names. Custom pricing requires a tailored document.');
  if(x.date){
    const d=new Date(x.date+'T12:00:00+05:30');
    if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==x.date)throw Error('Use YYYY-MM-DD');
    x.date=d;
  }
  console.log(quote(x.vendor,x.modules));
  writeFileSync(output,await renderProposal(x),{flag:'wx'});
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
