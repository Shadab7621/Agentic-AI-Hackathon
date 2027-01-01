import type { ContentBlock, Message } from "@aws-sdk/client-bedrock-runtime";
import { factsFor, notAskedFor, wrongCase } from "./cases.ts";
import { madeUp, notAllowed, onlyProtected } from "./check.ts";
import { languageOf, SPEAK, type Language } from "./language.ts";
import { say, textOf, toolCalls, toolResult, wantsPlan, type Data, type ToolCall } from "./tools.ts";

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
  think: (messages: Message[], language: Language) => Promise<Message>;
  /** Runs one tool through the AI's own door of the guard. */
  use: (name: string, input: Data) => Promise<Data>;
};

export type Answer = {
  answer: string;
  /** A plan the AI prepared, waiting for Riya. */
  plan: Data | null;
};

/** Sent back to the AI when its answer cannot be shown. */
function correction(wrong: string[], mixed: string[], banned: string[], language: Language): string {
  if (wrong.length > 0) {
    return `Your answer was not shown. These amounts are not in any tool result: ${wrong.join(", ")}. Answer again and use only amounts copied from the tool results, in digits. Call a tool if you have not yet.`;
  }
  if (mixed.length > 0) {
    return `Your answer was not shown. It gave the amount of one case for another case. The right ones are: ${mixed.join(" ")} Answer again.`;
  }
  if (banned.length > 0) {
    return `Your answer was not shown because of this: "${banned.join(" ")}" You can only prepare a plan. Nothing is paused or approved yet, a plan exists only after propose_plan worked, protected payments must be paid, the optional ones are not protected, nobody knows what her bank or shop charges, guesses such as "likely" are not allowed, and dates are written like 6 Jan. If there is no plan, do not mention one. Answer again.`;
  }
  return `Answer again with the same meaning. ${SPEAK[language]}`;
}

/** Runs every tool the AI asked for, and remembers what came back. */
async function useTools(
  reply: Message,
  outside: Outside,
  seen: Data[],
  mayPlan: boolean,
  question: string,
): Promise<ContentBlock[]> {
  const results: ContentBlock[] = [];
  for (const call of toolCalls(reply)) {
    let data: Data;
    if (seen.length >= MAX_TOOLS) data = { message: "No more tools. Answer now." };
    else if (call.name === "propose_plan" && !mayPlan) data = { message: "No plan was made, because she did not ask for one that is allowed. Answer her question." };
    else if (call.name === "propose_plan" && notAskedFor(question, call.input.skip, seen[0])) data = { message: notAskedFor(question, call.input.skip, seen[0]) };
    else data = await outside.use(call.name, call.input);
    seen.push(data);
    results.push(toolResult(call, data));
  }
  return results;
}

/** Answers one question. */
export async function ask(question: string, outside: Outside): Promise<Answer> {
  // Every question starts with the forecast, and with the case she asks about already worked out.
  const forecast = await outside.use("get_forecast", {});
  const first: ToolCall = { id: "first", name: "get_forecast", input: {} };
  const messages: Message[] = [
    say(question),
    { role: "assistant", content: [{ toolUse: { toolUseId: first.id, name: first.name, input: {} } }] },
    { role: "user", content: [toolResult(first, { ...forecast, answer_to_her_question: factsFor(question, forecast) })] },
  ];
  const seen: Data[] = [forecast];
  const language = languageOf(question);
  let askedForLanguage = false;
  const plan = () => seen.findLast((data) => data.status === "pending") ?? null;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    let reply: Message;
    try {
      reply = await outside.think(messages, language);
    } catch (error) {
      // The plan is already saved, so Riya must hear about it.
      if (plan()) return { answer: PLAN_READY, plan: plan() };
      throw error;
    }
    messages.push({ role: "assistant", content: reply.content });

    const results = await useTools(reply, outside, seen, wantsPlan(question) && !onlyProtected(question, seen), question);
    if (results.length > 0) {
      messages.push({ role: "user", content: results });
      continue;
    }

    const answer = textOf(reply);
    const wrong = madeUp(answer, seen);
    const mixed = wrongCase(answer, seen);
    const banned = notAllowed(answer, seen);
    if (answer !== "" && wrong.length === 0 && mixed.length === 0 && banned.length === 0) {
      // A true answer in the wrong language is sent back once, but never thrown away.
      if (askedForLanguage || languageOf(answer) === language) return { answer, plan: plan() };
      askedForLanguage = true;
    }
    messages.push(say(correction(wrong, mixed, banned, language)));
  }
  return { answer: plan() ? PLAN_READY : SORRY, plan: plan() };
}
