// Asks the same first message twice and shows that the second answer is free. Nothing is sent to anyone.
import { askClaude, type Turn } from '../src/server/agent/brain';
import { cacheableQuestion, cachedAnswer, rememberAnswer } from '../src/server/agent/cache';
import { checkReply } from '../src/server/agent/guard';

const messages = [
  'Hi Shotlin, I saw your video. I need a multi grocery dukaan application. Please share details.',
  'hi shotlin i saw your video, i need a multi grocery dukaan application please share details!!',
];

(async () => {
  for (const text of messages) {
    const turns: Turn[] = [{ from: 'customer', text }];
    const question = cacheableQuestion(turns)!;
    const start = Date.now();
    let answer = await cachedAnswer(question);
    const source = answer ? 'CACHE' : 'AI';
    if (!answer) {
      answer = await askClaude('Customer', turns);
      if (!checkReply(answer.reply)) await rememberAnswer(question, answer);
    }
    console.log(source, `${Date.now() - start} ms`, `$${answer.costUsd ?? 0}`, answer.reply.slice(0, 60).replace(/\n/g, ' '));
  }
  process.exit(0);
})();
