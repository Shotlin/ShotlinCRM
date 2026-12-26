// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { flushProofs, reviewer } from './review';
import { handleFounderDecision } from './claim';

const m = vi.hoisted(()=>({query:vi.fn(),last:vi.fn(),notice:vi.fn(),send:vi.fn(),select:vi.fn(),transaction:vi.fn(),invoice:vi.fn()}));
vi.mock('../db/client',()=>({pool:{query:m.query},db:{select:()=>({from:()=>({where:()=>({limit:m.select})})}),transaction:m.transaction}}));
vi.mock('../agent/alert',()=>({adminPhones:()=>['admin','second']}));
vi.mock('../agent/owner-updates',()=>({notifyOwnerOnce:m.notice}));
vi.mock('../services/messages/window-policy',()=>({lastReply:m.last}));
vi.mock('../services/messages/send',()=>({sendInternalMessage:m.send,sendManualMessage:m.send}));
vi.mock('../services/invoicing/issue',()=>({createGstInvoice:m.invoice}));
vi.mock('./send',()=>({amountsFor:vi.fn()}));
vi.mock('../storage',()=>({}));
vi.mock('../services/share/store',()=>({}));
vi.mock('../services/crm/mutations',()=>({}));
vi.mock('../services/invoicing/pdf',()=>({}));
vi.mock('../costing/meter',()=>({}));

const owner={phone:'admin',name:'Demo',id:'owner'};
const result=(...rows:unknown[])=>({rows});
const proof={key:'agent:proof:12:msg',media:'original',body:'Unverified',id:12};
beforeEach(()=>{
  vi.resetAllMocks();
  m.send.mockResolvedValue({});
  vi.stubEnv('PAYMENT_REVIEW_PHONE','admin');
});
it('holds evidence behind the window, sends one notice and attaches it when open',async()=>{
  for(const open of [false,true]){
    m.query.mockResolvedValueOnce(result(owner)).mockResolvedValueOnce(result(proof));
    m.last.mockResolvedValueOnce(open ? {at:new Date()} : null);
    expect(await flushProofs('w')).toBe(Number(open));
    expect(m.send).toHaveBeenCalledTimes(Number(open));
  }
  expect(m.notice).toHaveBeenCalledOnce();
  expect(m.send).toHaveBeenCalledWith(expect.objectContaining({leadId:'owner',mediaId:'copy-agent:proof:12:msg',body:'Unverified',clientIdempotencyKey:proof.key}));
});
it('never sends to another admin or falls back to a non-admin',async()=>{
  m.query.mockResolvedValueOnce(result(owner));
  expect(await flushProofs('w','other')).toBe(0);
  vi.stubEnv('PAYMENT_REVIEW_PHONE','unlisted');
  expect(reviewer).toThrow();
  expect(m.send).not.toHaveBeenCalled();
});
it('blocks unrelated, ambiguous, stale and unauthorized approvals before invoice creation',async()=>{
  const decide=(text:string,person=owner)=>handleFounderDecision('w',person,text,'inbound');
  expect(await decide('yes')).toBeNull();
  expect(await decide('#P12 approve',{...owner,phone:'second'})).toMatch(/designated/);
  m.query.mockResolvedValueOnce(result({id:12},{id:13})).mockResolvedValueOnce(result({id:'prior'}));
  expect(await decide('approve')).toMatch(/payment ID/);
  m.query.mockResolvedValueOnce(result({id:12,message_id:'old'}));
  m.select.mockResolvedValueOnce([{id:12,status:'pending',messageId:'replacement'}]);
  expect(await decide('#P12 approve 2950')).toMatch(/latest/);
  expect(m.transaction).not.toHaveBeenCalled();
  expect(m.invoice).not.toHaveBeenCalled();
});
it('accepts a direct approve reply only on the single current proof and waits for missing billing',async()=>{
  const claim = {id:12,status:'pending',messageId:'msg',amount:2950,leadId:'buyer',utr:''};
  m.query.mockResolvedValueOnce(result({id:12,message_id:'msg',sent:'preview'})).mockResolvedValueOnce(result({id:'preview'}));
  m.select.mockResolvedValueOnce([claim]).mockResolvedValueOnce([{clientId:null}]);
  const set = vi.fn(()=>({where:()=>({returning:async()=>[{id:12}]})}));
  m.transaction.mockImplementation(fn=>fn({update:()=>({set})}));
  const report = await handleFounderDecision('w',owner,'approve','inbound');
  expect(set).toHaveBeenCalledWith(expect.objectContaining({status:'need_details',amount:2950,decidedBy:'Demo'}));
  expect(report).toContain('approved');
  expect(m.send).toHaveBeenCalledWith(expect.objectContaining({leadId:'buyer',clientIdempotencyKey:'agent:paid:yes:12'}));
  expect(m.invoice).not.toHaveBeenCalled();
});
