import {askClaude,type ExtraFields} from './src/server/agent/brain.ts';
import {detailPrompt,detailRequest,standardTerms,validateAnswer} from './src/server/agent/detailed.ts';
import {guidance,extraction,unsafeQuestion} from './src/server/agent/qualification.ts';
const proposalFields: ExtraFields = {
  ...extraction,
  proposal: { type: 'string', enum: ['none', 'offer', 'send'] },
  proposalModules: { type: 'string' },
  proposalVendor: { type: 'string', enum: ['single', 'multi', 'unknown'] },
  proposalBusiness: { type: 'string' },
  proposalCustom: { type: 'string' },
  agreement: { type: 'string', enum: ['none', 'ask', 'send'] },
  agreementPlan: { type: 'string', enum: ['monthly', 'onetime', 'unknown'] },
  agreementBusiness: { type: 'string' },
  agreementSignatory: { type: 'string' },
  agreementAddress: { type: 'string' },
  agreementGstin: { type: 'string' },
};
const text=`I have reviewed your FullMart Grocery Multi-Vendor proposal.
Before proceeding with payment, I need clarification on a few points:
1. What is the complete development timeline?
2. Are all Android apps published under my company account?
3. Will I receive complete source code and database ownership?
4. What will be the hosting charges after 6 months?
5. Is lifetime bug fixing or any warranty included?
6. Are payment gateway, SMS OTP and other third-party charges extra?
7. Can you provide a live working demo of all modules?
8. What happens to my data if I discontinue your subscription?
Please share all terms in writing before we proceed.`;
const req=detailRequest(text);
const d=await askClaude('Customer',[{from:'customer',text}],guidance+'\n'+detailPrompt(req.count,req.english)+'\n'+standardTerms,90000,'sonnet',undefined,proposalFields);
console.log(req,validateAnswer(d,new Set(),req),unsafeQuestion(d.reply,{requirement:'FullMart',modules:'grocery'}),d.reply.length,d.reply.replace(/https?:\S+/g,'[link]'));
