'use client';
import {useCallback,useEffect,useState} from 'react';
import {Button,ButtonLink} from '@/components/base/buttons/button';
import {Input} from '@/components/base/input/input';
import {planState,type Plan} from './plan';

export function PlanPanel({project,client}:{project?:string;client?:string}){
 const [plans,setPlans]=useState<Plan[]>([]),[owner,setOwner]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [action,choose]=useState(''),[date,setDate]=useState(''),[reference,setRef]=useState('');
 const [monthly,setMonthly]=useState(''),[purchase,setPurchase]=useState(''),[gst,setGst]=useState('18');
 const load=useCallback(async()=>{
 const res=await fetch('/api/project-plans?'+new URLSearchParams(project?{project}:{client:client||''}),{cache:'no-store'});
 if(!res.ok)throw Error('Could not load subscription.');
 const data=await res.json();setPlans(data.plans);setOwner(data.owner);
 },[client,project]);
 useEffect(()=>{void load().catch(()=>setError('Could not load subscription.'));},[load]);
 async function save(){
 setBusy(true);setError('');
 try{
 const payload=action==='setup'?{actionType:'setup',project,monthly:Number(monthly),purchase:Number(purchase),gst:Number(gst)}:{actionType:'record',project,action,date,reference,version:plans[0].history.length};
 const res=await fetch('/api/project-plans',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(!res.ok)throw Error((await res.json()).error);
 choose('');setRef('');setDate('');await load();
 }catch(e){setError(e instanceof Error?e.message:'Please retry.');}finally{setBusy(false)}
 }
 if(!plans.length&&!(project&&owner)&&!error)return null;
 return <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 text-body-regular text-text-primary">
 <h3 className="text-title-3-semibold">Subscription &amp; purchase</h3>
 {plans.map(plan=>{
 const state=planState(plan.history);
 const money=(amount:number)=>'₹'+(amount*(100+plan.gst)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
 return <div key={plan.project_id} className="flex flex-col gap-3">
 <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-body-medium">{plan.title}</span><span className="rounded-full bg-background-tertiary-default px-3 py-1 text-caption-1-semibold">{state.status}</span></div>
 <div className="grid gap-3 rounded-xl bg-background-secondary-default p-4 sm:grid-cols-3">
 {[[plan.history.some(e=>e.action==='Buyout paid')?'Monthly billing stopped':'Monthly plan',money(plan.monthly)],['One-time purchase',money(plan.purchase)],['Next renewal',state.renewal||'—']].map(([label,value])=><div key={label}><p className="text-caption-1-medium text-text-secondary">{label}</p><p className="text-headline-medium">{value}</p></div>)}</div>
 <p className="text-caption-1-medium text-text-secondary">Includes {plan.gst}% GST. Payments are recorded manually. No automatic debits.</p>
 {plan.history.map((e,i)=><p key={i} className="break-words text-body-2-medium">{e.date} · {e.action} · {e.reference}</p>)}
 {client?<ButtonLink variant="secondary" href={'/projects/'+plan.project_id}>Manage plan</ButtonLink>:owner&&!action&&<div className="flex flex-wrap gap-2">{state.actions.map(a=><Button variant="secondary" key={a} onClick={()=>choose(a)}>{a}</Button>)}</div>}
 </div>})}
 {!plans.length&&!action&&project&&owner&&<Button variant="secondary" onClick={()=>choose('setup')}>Add subscription</Button>}
 {action&&<div className="flex flex-col gap-3">
 {action==='setup'?<div className="grid gap-3 sm:grid-cols-3"><Input label="Monthly INR before tax" value={monthly} onChange={setMonthly}/><Input label="Buyout INR before tax" value={purchase} onChange={setPurchase}/><Input label="GST %" value={gst} onChange={setGst}/></div>:<>
 <p className="text-body-medium">{action==='Buyout paid'?'Confirm full buyout payment and any undisputed arrears have cleared. Renewals will stop. Record the signed transfer separately.':action==='Go live'?'Use the agreed business start date. The first renewal falls one month later.':'Record only after confirmation. This entry will remain in the plan history.'}</p>
 <div className="grid gap-3 sm:grid-cols-2"><Input label="Date (YYYY-MM-DD)" value={date} onChange={setDate}/><Input label="Payment or document reference" value={reference} onChange={setRef}/></div></>}
 <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void save()}>{action==='setup'?'Save plan':'Confirm · '+action}</Button><Button variant="secondary" disabled={busy} onClick={()=>{choose('');setError('');setRef('');setDate('')}}>Cancel</Button></div></div>}
 {error&&<p role="alert" className="text-text-error-primary">{error}</p>}
 </section>
}
