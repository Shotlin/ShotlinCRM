// Asks the agent the questions given on the command line and prints its answers. Nothing is sent.
import { askClaude } from '../src/server/agent/brain';
import { checkReply } from '../src/server/agent/guard';

(async () => {
  for (const question of process.argv.slice(2)) {
    const answer = await askClaude('Customer', [{ from: 'customer', text: question }]);
    console.log(`Q: ${question}\nA: ${answer.reply}\n-> ${answer.group}, blocked: ${checkReply(answer.reply) ?? 'no'}\n`);
  }
  process.exit(0);
})();
