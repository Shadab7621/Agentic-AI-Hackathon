import type { ContentBlock, Message } from "@aws-sdk/client-bedrock-runtime";
import { madeUp, notAllowed } from "./check.ts";
import { say, textOf, toolCalls, toolResult, type Data } from "./tools.ts";

/** One question can use at most this many AI requests. */
const MAX_TURNS = 5;
/** And at most this many tools. */
const MAX_TOOLS = 8;

const SORRY =
  "I could not check that answer, so I will not guess. The forecast and the fix on your Plan page are still right.";
const PLAN_READY =
  "I prepared a plan, and it waits for you on the Approvals page. Nothing is paused until you approve it there and pause the payment yourself in your UPI app.";

/** What the agent needs from outside. Tests use pretend versions. */
export type Outside = {
  /** Sends the conversation to the AI and gives back its reply. */
  think: (messages: Message[]) => Promise<Message>;
  /** Runs one tool through the AI's own door of the guard. */
  use: (name: string, input: Data) => Promise<Data>;
};

export type Answer = {
  answer: string;
  /** A plan the AI prepared, waiting for Riya. */
  plan: Data | null;
};

/** Sent back to the AI when its answer cannot be shown. */
function correction(wrong: string[], banned: string[]): string {
  if (wrong.length > 0) {
    return `Your answer was not shown. These amounts are not in any tool result: ${wrong.join(", ")}. Answer again and use only amounts copied from the tool results, in digits. Call a tool if you have not yet.`;
  }
  if (banned.length > 0) {
    return `Your answer was not shown because of this: "${banned.join(" ")}" You can only prepare a plan. Nothing is paused or approved yet, protected payments must be paid, and fees are not certain. Answer again.`;
  }
  return "Your answer was empty. Answer again in plain words.";
}

/** Runs every tool the AI asked for, and remembers what came back. */
async function useTools(
  reply: Message,
  outside: Outside,
  seen: Data[],
): Promise<ContentBlock[]> {
  const results: ContentBlock[] = [];
  for (const call of toolCalls(reply)) {
    const data = seen.length < MAX_TOOLS ? await outside.use(call.name, call.input) : { message: "No more tools. Answer now." };
    seen.push(data);
    results.push(toolResult(call, data));
  }
  return results;
}

/** Answers one question. */
export async function ask(question: string, outside: Outside): Promise<Answer> {
  const messages: Message[] = [say(question)];
  const seen: Data[] = [];
  const plan = () => seen.findLast((data) => data.status === "pending") ?? null;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    let reply: Message;
    try {
      reply = await outside.think(messages);
    } catch (error) {
      // The plan is already saved, so Riya must hear about it.
      if (plan()) return { answer: PLAN_READY, plan: plan() };
      throw error;
    }
    messages.push({ role: "assistant", content: reply.content });

    const results = await useTools(reply, outside, seen);
    if (results.length > 0) {
      messages.push({ role: "user", content: results });
      continue;
    }

    const answer = textOf(reply);
    const wrong = madeUp(answer, seen);
    const banned = notAllowed(answer, seen);
    if (answer !== "" && wrong.length === 0 && banned.length === 0) {
      return { answer, plan: plan() };
    }
    messages.push(say(correction(wrong, banned)));
  }
  return { answer: plan() ? PLAN_READY : SORRY, plan: plan() };
}
