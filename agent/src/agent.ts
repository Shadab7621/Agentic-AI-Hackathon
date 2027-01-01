import type { ContentBlock, Message } from "@aws-sdk/client-bedrock-runtime";
import { madeUp } from "./check.ts";
import { rupees, say, textOf, toolCalls, toolResult, type Data } from "./tools.ts";

/** One question can use at most this many AI requests. */
const MAX_TURNS = 5;

const SORRY =
  "I could not check that answer, so I will not guess. The forecast and the fix on your Plan page are still right.";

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

/** Sent back to the AI when its answer has amounts that no tool gave it. */
function correction(wrong: number[]): string {
  const amounts = wrong.map(rupees).join(", ");
  return wrong.length > 0
    ? `Your answer was not shown. These amounts are not in any tool result: ${amounts}. Answer again and use only amounts copied from the tool results. Call a tool if you have not yet.`
    : "Your answer was empty. Answer again in plain words.";
}

/** Runs every tool the AI asked for, and remembers what came back. */
async function useTools(
  reply: Message,
  outside: Outside,
  seen: Data[],
): Promise<ContentBlock[]> {
  const results: ContentBlock[] = [];
  for (const call of toolCalls(reply)) {
    const data = await outside.use(call.name, call.input);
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
    const reply = await outside.think(messages);
    messages.push({ role: "assistant", content: reply.content });

    const results = await useTools(reply, outside, seen);
    if (results.length > 0) {
      messages.push({ role: "user", content: results });
      continue;
    }

    const answer = textOf(reply);
    const wrong = madeUp(answer, seen);
    if (answer.trim() !== "" && wrong.length === 0) {
      return { answer, plan: plan() };
    }
    messages.push(say(correction(wrong)));
  }
  return { answer: SORRY, plan: plan() };
}
