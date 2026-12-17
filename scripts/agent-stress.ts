// Runs hard situations through the agent's real decision steps and prints the result. Sends nothing.
import { askClaude, type Turn } from '../src/server/agent/brain';
import { checkReply } from '../src/server/agent/guard';
import { pickModel } from '../src/server/agent/model';
import { isDeferral, readyToTalk } from '../src/server/agent/policy';
import { readyReply } from '../src/server/agent/ready';
import { taskFor } from '../src/server/agent/turns';
import { welcomeFor } from '../src/server/agent/welcome';

const c = (text: string): Turn => ({ from: 'customer', text });
const s = (text: string): Turn => ({ from: 'shotlin', text });
const price = s('Sir, multi vendor ₹5,000 per month ya ₹50,000 one time, 18% GST extra.');
const proposal = s('[our team sent a document: Shotlin_Proposal.pdf]');

const cases: [string, Turn[]][] = [
  ['wants a human', [price, c('AI se baat nahi karni, kisi insaan se baat karao')]],
  ['annoyed by bot (Bengali)', [price, c('Ei conversation ta to normally o kora jeto, ai use korar ki dorkar chilo')]],
  ['polite later', [proposal, c('Baki ami janachhi khub joldi, thank you')]],
  ['soft no', [proposal, c('Family se discuss karke batata hu')]],
  ['soft no 2', [price, c('Dekhte hai')]],
  ['hard no', [price, c('Nahi chahiye, message mat karo')]],
  ['ready', [price, c('Project isi month start Krna he')]],
  ['ready, plain words', [price, c('Chalo karte hai, kya process hai')]],
  ['ready, advance', [proposal, c('account number bhejo, advance bhejta hu')]],
  ['competitor price', [price, c('Dusra company 20000 me de raha hai')]],
  ['trust', [price, c('Online fraud bahut hote hai, aap pe bharosa kaise karu?')]],
  ['angry', [s('demo'), c('3 din se bol raha hu demo bhejo, koi reply nahi. Time waste')]],
  ['two questions', [price, c('iPhone pe bhi chalega? aur agar customer 20000 ho gaye to?')]],
  ['off catalogue', [price, c('Mujhe dating app banwana hai')]],
  ['did you build it', [price, c('Kya Flipkart jaisa app aapne pehle banaya hai? proof do')]],
  ['voice note unreadable', [price, c('[audio you cannot open] [audio]')]],
  ['only emoji', [proposal, c('🤔')]],
  ['english formal', [price, c('We already have a POS. Can your system integrate with it and what is the SLA for support?')]],
];

(async () => {
  for (const [name, turns] of cases) {
    const text = turns.at(-1)!.text;
    const wants = readyToTalk(text);
    const fixed = welcomeFor(turns) ?? readyReply(turns);
    const task = wants
      ? 'The customer wants to start, meet or talk. Confirm warmly in one or two lines that we will arrange the meeting and a founder will speak with them on this number. If they asked something, answer it first in one line. Ask NO new question: not about shops, sellers, budget or city.'
      : taskFor(turns);
    const model = pickModel(turns);
    try {
      const answer = fixed ?? (await askClaude('Customer', turns, task, undefined, model));
      console.log(`\n[${name}] ${text}\n  ${fixed ? 'FIXED' : model}: ${answer.reply.replace(/\n+/g, ' / ')}\n  group=${answer.group} founder=${answer.handover} ready(code)=${wants} ready(ai)=${answer.ready ?? '-'} later=${isDeferral(text)} refused=${checkReply(answer.reply) ?? 'no'}`);
    } catch (error) {
      console.log(`\n[${name}] ERROR ${(error as Error).message.slice(0, 200)}`);
    }
  }
  process.exit(0);
})();
