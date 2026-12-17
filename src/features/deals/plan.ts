export type PlanEntry = {action:string;date:string;reference:string};
export type Plan = {project_id:string;title:string;monthly:number;purchase:number;gst:number;history:PlanEntry[]};
export function planState(history:PlanEntry[]){
  const has=(a:string)=>history.some(e=>e.action===a);
  const live=history.find(e=>e.action==='Go live');
  const months=history.filter(e=>e.action==='Renewal paid').length+1;
  let renewal='';
  if(live && !has('Buyout paid') && !has('Close subscription')){
    const d=new Date(live.date+'T00:00:00Z');
    const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months+1,0));
    last.setUTCDate(Math.min(last.getUTCDate(),d.getUTCDate()));
    renewal=last.toISOString().slice(0,10);
  }
  const next=['Advance paid','Balance paid','Go live'].find(a=>!has(a));
  if(has('Transfer signed'))return {status:'Full ownership transferred',actions:[],renewal};
  if(has('Buyout paid'))return {status:'Buyout paid · transfer pending',actions:['Transfer signed'],renewal};
  if(has('Close subscription'))return {status:has('Export delivered')?'Closed · export delivered':'Closed · data export due',actions:has('Export delivered')?[]:['Export delivered'],renewal};
  return {status:next?({'Advance paid':'Advance pending','Balance paid':'Delivery balance pending','Go live':'Awaiting go-live'}[next]):'Monthly subscription',actions:[next||'Renewal paid','Buyout paid','Close subscription'],renewal};
}
