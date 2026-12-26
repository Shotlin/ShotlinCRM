// @vitest-environment node
import { expect,it,vi } from 'vitest';
import { haikuUsd } from './meter';
import { day,midnight,dateKey } from './providers';
import { report,serviceBreakdown,measuredRates,messagesByCategory,windowFor } from './report';
import { weekEnd } from './schedule';
import { VoiceUsage } from '../voice/usage';

const query=vi.hoisted(()=>vi.fn());
vi.mock('../db/client',()=>({pool:{query}}));
const now=Date.parse('2026-12-20T18:30:00Z');
const start=midnight(now);
it('anchors day, month and last completed week to India time',()=>{
  expect(windowFor('today',now)).toEqual({days:1,start:now});
  expect(windowFor('month',now).days).toBe(21);
  expect(dateKey(weekEnd(now))).toBe('2026-12-20');
  expect(dateKey(weekEnd(now-day-1))).toBe('2026-12-13');
});
it('counts free messages and averages over delivered volume only, with exclusive upper bound',()=>{
  const points=[{start:start/1000,volume:2,cost:0,pricing_category:'SERVICE',pricing_type:'FREE_CUSTOMER_SERVICE'},
    {start:start/1000,volume:3,cost:.5,pricing_category:'SERVICE',pricing_type:'REGULAR'},
    {start:(start+day)/1000,volume:1,cost:2,pricing_category:'UTILITY'}];
  const m=messagesByCategory({currency:'USD',points},start,start+day,90);
  expect(m.rows.find(r=>r.category==='SERVICE')).toMatchObject({volume:5,free:2,cost:45});
  expect(m.rows.find(r=>r.category==='UTILITY')?.volume).toBe(0);
  expect(messagesByCategory(undefined,start,start+day,90).known).toBe(false);
  expect(messagesByCategory({currency:'USD',points},start,start+day,null).known).toBe(false);
});
it('weights cost by recorded seconds, keeping missing prices out of denominators',()=>{
  const usage=new VoiceUsage();
  const v=usage.estimate(60,'inbound');
  const rates=measuredRates([{...v,estimatedInr:1},{...v,seconds:180,estimatedInr:9},{...v,estimatedInr:null}]);
  expect(rates).toMatchObject({count:2,minute:2.5,call:5});
  expect(measuredRates([]).minute).toBeNull();
});
it('prices supported API usage and leaves unknown models unpriced',()=>{
  const usage={input_tokens:1000,output_tokens:2000,cache_read_input_tokens:5000};
  expect(haikuUsd('claude-haiku-5-5',usage)).toBeCloseTo(.00115,7);
  expect(haikuUsd('another-model',usage)).toBeNull();
});
it('adds Meta line charges once and keeps warm-up, note and call usage separate',async()=>{
  const at=new Date(now);
  const feed=(event_id:string,facts:object)=>({event_id,facts,occurred_at:at});
  const event=(kind:string,facts:object)=>({kind,facts,occurred_at:at});
  const sets=[
    [feed('fx',{rate:90}),feed('call_analytics',{currency:'INR',points:[{start:start/1000,cost:3,count:2,average_duration:30}]})],
    [event('voice',{seconds:60,route:'india-outbound',estimatedInr:4,sttInr:1,ttsInr:2,whatsappInr:1}),
     event('model',{task:'Owner',model:'sonnet',usd:.1}),event('warm',{cacheFills:2,ttsCharacters:500,ttsInr:1}),event('note',{seconds:6,inr:.05})],
    [],[{spent_at:at,amount_minor:500}],[{connected:2}],[],[],
  ];
  for(const rows of sets)query.mockResolvedValueOnce({rows});
  const r=await report('workspace','today',now+1000);
  expect(r.total).toBeCloseTo(21.05,5);
  expect(r.totals.sarvam).toBeCloseTo(4.05,5);
  expect(r.rates.call).toEqual(4);
  for(const [,params] of query.mock.calls)expect(params[0]).toBe('workspace');
});

it('reconciles Meta Service costs by country independently of the monthly allowance',()=>{
  const time=Date.parse('2026-12-21T00:23:00+05:30');
  const from=windowFor('7d',time).start;
  const month=windowFor('month',time).start;
  const point=(country:string,volume:number,cost:number,at=from)=>({
    start:at/1000,volume,cost,country,pricing_category:'SERVICE',pricing_type:cost?'REGULAR':'FREE_CUSTOMER_SERVICE',
  });
  const points=[point('IN',408,0,month),point('IN',599,0),point('IN',1174,135.01,from+2*day),
    point('PK',9,9.90,from+3*day),point('BD',3,.8136,from+4*day),point('CA',3,.7473,from+4*day),
    point('IN',10,1.15,month-day),point('IN',100,15,time),{...point('IN',20,10),pricing_category:'UTILITY'}];
  const feed={currency:'INR' as const,points};
  const service=serviceBreakdown(feed,from,time,null)!;
  expect(service).toMatchObject({monthFree:1007,monthPaid:1189,firstPaid:'2026-12-17'});
  expect(service.markets[0]).toEqual({country:'IN',paid:1174,free:599,cost:135.01});
  const sum=service.markets.reduce((n,r)=>n+r.cost,0);
  expect(sum).toBeCloseTo(146.4709,6);
  expect(sum).toBeCloseTo(messagesByCategory(feed,from,time,null).rows.find(x=>x.category==='SERVICE')!.cost,6);
  expect(serviceBreakdown(undefined,from,time,null)).toBeNull();
  expect(serviceBreakdown({...feed,currency:'USD'},from,time,null)).toBeNull();
  expect(serviceBreakdown({...feed,currency:'USD'},from,time,90)?.markets[0].cost).toBeCloseTo(135.01*90);
  expect(serviceBreakdown(feed,month-day,month+1,null)).toMatchObject({monthFree:408,monthPaid:0,firstPaid:null});
});
