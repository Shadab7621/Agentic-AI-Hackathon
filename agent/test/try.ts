// Asks the real AI a few questions about Riya's invented week. Costs about 1 cent.
//   AWS_PROFILE=closecall npm run try
//   AWS_PROFILE=closecall npm run try -- "Can I skip the rent?"
import { ask } from "../src/agent.ts";
import { nova } from "../src/nova.ts";
import { pretendGuard } from "./pretend-guard.ts";

const own = process.argv.slice(2);
const questions = own.length > 0 ? own : ["Will my payments go through this week?", "Please set up the gym skip."];

for (const question of questions) {
  let turns = 0;
  const used: string[] = [];
  const { answer, plan } = await ask(question, {
    think: async (messages, language) => {
      turns++;
      const reply = await nova(messages, language);
      if (process.env.SHOW) console.log("   ", JSON.stringify(reply.content));
      return reply;
    },
    use: (name, input) => (used.push(`${name} ${JSON.stringify(input)}`), pretendGuard(name, input)),
  });
  console.log(`\nQ: ${question}\nA: ${answer}\n   [${turns} AI requests; ${used.join(", ") || "no tools"}; plan: ${plan?.title ?? "none"}]`);
}
