// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { canDispatch, noticeKey } from './window-policy';
import { leadAlert,ownerNotice,reminders } from '../../agent/link-templates';
import { notifyOwnerOnce,packUpdates,flushOwnerUpdates } from '../../agent/owner-updates';

const m=vi.hoisted(()=>({query:vi.fn(),send:vi.fn(),templates:vi.fn(),eligible:vi.fn()}));
vi.mock('../../db/client',()=>({pool:{query:m.query}}));
vi.mock('../../integrations/whatsapp/templates',()=>({listMetaTemplates:m.templates}));
vi.mock('../../integrations/whatsapp/send',()=>({usesCloudTransport:()=>true}));
vi.mock('../../agent/link-reminder',()=>({eligibleLink:m.eligible}));
vi.mock('./send',()=>({sendInternalMessage:m.send}));
const now=Date.parse('2026-12-21T11:00:00+05:30');
const lead={id:'lead',phone:'customer',tags:[]};
const owner={id:'admin',phone:'owner',tags:[]};
const reply={id:'in1',at:new Date(now-86400000)};
const allowed={language:'en',supported:true,category:'UTILITY',variableCount:0};
beforeEach(()=>{
  vi.useFakeTimers();vi.setSystemTime(now);vi.stubEnv('AGENT_ADMIN_PHONE','owner');
  m.query.mockResolvedValue({rows:[reply]});
  m.templates.mockResolvedValue([{...ownerNotice,...allowed}]);
});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();vi.resetAllMocks()});
it('closes exactly at 24 hours even for ordinary approved templates and rechecks the send time',async()=>{
  const template={waTemplate:{name:'shotlin_enquiry_update',language:'en',variables:[]}};
  vi.setSystemTime(now-1);
  expect(await canDispatch('w',lead,template)).toBe(true);
  vi.setSystemTime(now);
  expect(await canDispatch('w',lead,template)).toBe(false);
  expect(await canDispatch('w',lead,{body:'text'})).toBe(false);
  m.query.mockResolvedValueOnce({rows:[]});
  expect(await canDispatch('w',lead,template)).toBe(false);
  m.query.mockResolvedValueOnce({rows:[{id:'in2',at:new Date(now)}]});
  expect(await canDispatch('w',lead,{body:'answer'})).toBe(true);
});
it('permits only a verified Utility notice to the configured owner for the active unanswered period',async()=>{
  const msg={clientIdempotencyKey:noticeKey(owner.id,reply),waTemplate:{name:ownerNotice.name,language:'en',variables:[]}};
  expect(await canDispatch('w',owner,msg)).toBe(true);
  expect(await canDispatch('w',lead,msg)).toBe(false);
  m.templates.mockResolvedValueOnce([{...ownerNotice,...allowed,category:'MARKETING'}]);
  expect(await canDispatch('w',owner,msg)).toBe(false);
  m.query.mockResolvedValueOnce({rows:[{id:'in2',at:new Date(now)}]});
  expect(await canDispatch('w',owner,msg)).toBe(false);
});
it('never sends another owner template until a new inbound message',async()=>{
  for(const rowCount of [0,1,1]){
    m.query.mockResolvedValueOnce({rows:[{phone:'owner'}]}).mockResolvedValueOnce({rows:[reply]}).mockResolvedValueOnce({rowCount});
    await notifyOwnerOnce('w','admin');
  }
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(m.send.mock.calls[0][0].clientIdempotencyKey).toBe(noticeKey('admin',reply));
  expect(await flushOwnerUpdates('w','admin','stale')).toBe(0);
});
it('packs pending data together in order instead of sending individual messages',()=>{
  const rows=['A','B','C'.repeat(3790)].map((body,i)=>({event_key:String(i),body}));
  const packed=packUpdates(rows);
  expect(packed.map(x=>x.keys)).toEqual([['0','1'],['2']]);
  expect(packed[0].body).toContain('A\n\nB');
});
it('requires a still eligible link and an exact approved gentle template',async()=>{
  const spec=reminders.agreement;
  const msg={clientIdempotencyKey:'agent:reminder:orig',body:spec.body.replace('{{1}}','AGR'),waTemplate:{name:spec.name,language:'en',variables:['AGR']}};
  m.templates.mockResolvedValue([{...spec,...allowed,variableCount:1}]);
  m.eligible.mockResolvedValueOnce({kind:'agreement',reference:'AGR'}).mockResolvedValueOnce(null);
  expect(await canDispatch('w',lead,msg)).toBe(true);
  expect(await canDispatch('w',lead,msg)).toBe(false);
  expect(await canDispatch('w',lead,{...msg,clientIdempotencyKey:'manual'})).toBe(false);
});

it('blocks old sales follow-ups even while chat is open and preserves replies and valid call requests',async()=>{
  m.query.mockResolvedValue({rows:[{id:'current',at:new Date(now-1)}]});
  for(const kind of ['follow','nudge','close','callremind']){
    expect(await canDispatch('w',lead,{clientIdempotencyKey:'agent:'+kind+':current'})).toBe(false);
  }
  expect(await canDispatch('w',lead,{clientIdempotencyKey:'agent:current'})).toBe(true);
  const ask={clientIdempotencyKey:'agent:permission:current'};
  expect(await canDispatch('w',lead,ask)).toBe(true);
  expect(await canDispatch('w',{...lead,tags:['opted-out']},ask)).toBe(false);
  m.query.mockResolvedValue({rows:[reply]});
  expect(await canDispatch('w',lead,ask)).toBe(false);
});

it('only allows branded signing pages for agreement delivery and rejects storage links across chats', async () => {
  vi.setSystemTime(now - 1000);
  const clientIdempotencyKey = 'agent:agreement:link:123';
  const body = 'https://crm.shotlin.in/s/' + 'a'.repeat(43);
  expect(await canDispatch('w',lead,{clientIdempotencyKey,body})).toBe(true);
  for (const bad of [body+'/agreement', body.replace('crm.shotlin.in','example.org'), body+' '+body]) {
    expect(await canDispatch('w',lead,{clientIdempotencyKey,body:bad})).toBe(false);
  }
  for (const bad of ['https://test.r2.cloudflarestorage.com/a.pdf','https://example.org/a?X-Amz-Signature=abcd','https://bucket.s3.amazonaws.com/a']) {
    expect(await canDispatch('w',lead,{body:bad})).toBe(false);
  }
});

it('denies previously queued messages to restricted numbers and paused automations',async()=>{
 for(const l of [{...lead,phone:'+92 300 1234567'},{...lead,tags:['restricted:nonbuyer']},{...lead,tags:['agent-off']}]){
  expect(await canDispatch('w',l,{clientIdempotencyKey:'agent:permission:x'})).toBe(false);
 }
});

it('reopens a closed chat only for a client with a signed proposal, with the enquiry update',async()=>{
  vi.setSystemTime(now+3600000);
  m.templates.mockResolvedValue([{name:'shotlin_enquiry_update',language:'en',supported:true,category:'UTILITY',variableCount:2,body:''}]);
  const msg={clientIdempotencyKey:'agent:reopen:agreement:lead',waTemplate:{name:'shotlin_enquiry_update',language:'en',variables:['Tarun','23 Dec']}};
  let signed=true;
  m.query.mockImplementation(async(sql:string)=>/deal_documents/.test(sql)?{rows:signed?[{}]:[]}:{rows:[reply]});
  expect(await canDispatch('w',lead,msg)).toBe(true);
  signed=false;
  expect(await canDispatch('w',lead,msg)).toBe(false);
  signed=true;
  expect(await canDispatch('w',lead,{...msg,waTemplate:{...msg.waTemplate,name:'shotlin_grocery_app'}})).toBe(false);
  expect(await canDispatch('w',lead,{...msg,clientIdempotencyKey:'manual:x'})).toBe(false);
});

it('lets a serious lead reach a founder whose window is closed, and nobody else',async()=>{
  m.templates.mockResolvedValue([{...leadAlert,...allowed,variableCount:4}]);
  const msg={clientIdempotencyKey:'agent:alert:ready:lead1:owner:2026-12-21:',waTemplate:{name:leadAlert.name,language:'en',variables:['A','B','C','D']}};
  expect(await canDispatch('w',owner,msg)).toBe(true);
  expect(await canDispatch('w',lead,msg)).toBe(false);
  expect(await canDispatch('w',owner,{...msg,clientIdempotencyKey:'manual'})).toBe(false);
  expect(await canDispatch('w',owner,{...msg,waTemplate:{...msg.waTemplate,variables:['A']}})).toBe(false);
  m.templates.mockResolvedValue([{...leadAlert,...allowed,variableCount:4,body:'changed'}]);
  expect(await canDispatch('w',owner,msg)).toBe(false);
});
