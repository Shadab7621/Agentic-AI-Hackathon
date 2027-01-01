// One question on your own computer. The local server (server/examples/local.rs) starts this.
// Reads { session, question }, and writes { answer, plan }.
import { text } from "node:stream/consumers";
import type { Message } from "@aws-sdk/client-bedrock-runtime";
import { ask } from "../src/agent.ts";
import { doorFor, rupees, type Data } from "../src/tools.ts";

const { session, question } = JSON.parse(await text(process.stdin)) as { session: string; question: string };

/** A free pretend AI. It looks at the forecast, and makes the gym plan when asked. */
async function pretend(messages: Message[]): Promise<Message> {
  const use = (name: string, input = {}): Message => ({
    role: "assistant",
    content: [{ toolUse: { toolUseId: name, name, input } }],
  });
  const wantsPlan = /set up|plan|skip|pause/i.test(question);
  // The first message holds the forecast already.
  if (messages.length === 3 && wantsPlan) return use("propose_plan", { skip: ["gym"] });
  const last = messages.at(-1)!.content![0]!.toolResult?.content?.[0]?.json as Data | undefined;
  const failure = last?.first_failure as { date: string; short: string } | null | undefined;
  const answer = wantsPlan
    ? last?.status === "pending"
      ? "The plan is ready. Approve it on the Approvals page, then pause the payment yourself in your UPI app."
      : `That was refused. ${String(last?.message)}`
    : failure
      ? `A payment is ${failure.short} short on ${failure.date}.`
      : `Your payments look fine. Your balance is ${String(last?.balance ?? rupees(0))}.`;
  return { role: "assistant", content: [{ text: `(Pretend AI) ${answer}` }] };
}

const think = process.env.AI === "nova" ? (await import("../src/nova.ts")).nova : pretend;

const answer = await ask(question, {
  think,
  use: async (name, input) => {
    const door = doorFor(name, input);
    if (!door) return { message: "There is no such tool." };
    const reply = await fetch(`http://localhost:8788${door.path}`, {
      method: door.method,
      headers: { "content-type": "application/json", "x-session": session },
      body: door.body ? JSON.stringify(door.body) : undefined,
    });
    return (await reply.json()) as Data;
  },
});
process.stdout.write(JSON.stringify(answer));
