// Real questions from today's chats, answered as the agent would live. Sends nothing.
import { askClaude, type Turn } from '../src/server/agent/brain';
import { checkReply } from '../src/server/agent/guard';
import { pickModel } from '../src/server/agent/model';
import { readyToTalk } from '../src/server/agent/policy';
import { readyTask, taskFor } from '../src/server/agent/turns';

const c = (text: string): Turn => ({ from: 'customer', text });
const s = (text: string): Turn => ({ from: 'shotlin', text });
const hitesh = [
  c('Hi'),
  s('Hello sir, Shotlin se. Hum aapke brand ka multi vendor system banate hain. Multi vendor ₹5,000/month ya ₹50,000 one time. Demo: https://shotlin.in/fullmart'),
  c('Hamare yahan bahut food stalls, kirana, gym, fashion ki dukaan hai. Aap app banao jisme sab apni dukaan list kar sake'),
  s('Ji sir, ho jayega. Ye multi vendor model hai.'),
];
const cases: Turn[][] = [
  [...hitesh, c('aap batao 5000 wala monthly aur 50000 wala one time, kya farak hai? samjha nahi')],
  [s('Sir multi grocery ke liye monthly ₹5,000 ya one time ₹50,000. Kaunsa plan?'), c('app ka insta page send karo')],
  [c('Aditya here. Do you give the source code and what happens after 6 months?')],
];

(async () => {
  for (const turns of cases) {
    const last = turns.at(-1)!.text;
    const model = pickModel(turns);
    const answer = await askClaude('Customer', turns, readyToTalk(last) ? readyTask : taskFor(turns), undefined, model);
    console.log(`\nQ: ${last}\n[${model}] ${answer.reply}\n  refused=${checkReply(answer.reply) ?? 'no'} needsYou=${answer.handover}`);
  }
  process.exit(0);
})();
