// Compares models on real-style chats: tone, time and cost. Nothing is sent.
import { askClaude, type Turn } from '../src/server/agent/brain';
import { checkReply } from '../src/server/agent/guard';

const models = ['haiku', 'sonnet'];
const chats: Turn[][] = [
  [{ from: 'customer', text: 'Mera restaurant hai Surat me, zomato bahut commission kaat leta hai. apna app ho sakta hai kya? demo bhejo' }],
  [{ from: 'customer', text: 'Hi Shotlin, I saw your video. I need a multi grocery dukaan application. Please share details.' }],
  [
    { from: 'customer', text: 'meri kirana dukan hai' },
    { from: 'shotlin', text: 'Accha sir, apni dukan ke liye app. Price single vendor ke liye ₹3,000 per month ya ₹30,000 one time hai.' },
    { from: 'customer', text: 'mehenga lag raha hai, pata nahi chalega ya nahi' },
  ],
];

(async () => {
  for (const model of models) {
    process.env.AGENT_MODEL = model;
    let time = 0;
    let cost = 0;
    console.log(`\n=== ${model}`);
    for (const chat of chats) {
      const start = Date.now();
      const answer = await askClaude('Customer', chat);
      time += Date.now() - start;
      cost += answer.costUsd ?? 0;
      console.log(`\nC: ${chat.at(-1)!.text}\nS: ${answer.reply}${checkReply(answer.reply) ? `  [BLOCKED ${checkReply(answer.reply)}]` : ''}`);
    }
    console.log(`\naverage ${(time / chats.length / 1000).toFixed(1)} s, $${(cost / chats.length).toFixed(5)} per reply`);
  }
  process.exit(0);
})();
