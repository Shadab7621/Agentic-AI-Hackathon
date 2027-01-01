import assert from "node:assert/strict";
import { test } from "node:test";
import type { Message } from "@aws-sdk/client-bedrock-runtime";
import { ask, type Outside } from "../src/agent.ts";
import { pretendGuard } from "./pretend-guard.ts";

const says = (text: string): Message => ({ role: "assistant", content: [{ text }] });
const uses = (name: string, input = {}): Message => ({
  role: "assistant",
  content: [{ toolUse: { toolUseId: `t-${name}`, name, input } }],
});

/** A pretend AI that gives these replies in order. Keeps a copy of what it was sent. */
function pretend(...replies: Message[]) {
  const sent: Message[][] = [];
  const outside: Outside = {
    think: async (messages) => {
      sent.push(structuredClone(messages));
      return replies[Math.min(sent.length, replies.length) - 1]!;
    },
    use: pretendGuard,
  };
  return { sent, outside };
}

test("starts with the forecast, and with her own case worked out", async () => {
  const { sent, outside } = pretend(says("Your Laptop EMI is ₹848 short on 6 Jan."));
  assert.deepEqual(await ask("Am I safe?", outside), {
    answer: "Your Laptop EMI is ₹848 short on 6 Jan.",
    plan: null,
  });
  assert.deepEqual(sent[0]![0], { role: "user", content: [{ text: "Am I safe?" }] });
  assert.equal(sent[0]!.length, 3);
  const facts = sent[0]![2]!.content![0]!.toolResult!.content![0]!.json as Record<string, unknown>;
  assert.equal(facts.balance, "₹19,500");
  assert.deepEqual(facts.answer_to_her_question, [
    "If you skip nothing, Laptop EMI still fails: ₹848 short on that day, and ₹1,447 short in total.",
  ]);
});

test("two tools in one reply both get an answer", async () => {
  const both: Message = {
    role: "assistant",
    content: [...uses("get_forecast").content!, ...uses("get_month").content!],
  };
  const { sent, outside } = pretend(both, says("The gym is optional."));
  await ask("Explain", outside);
  assert.equal(sent[1]!.at(-1)!.content!.length, 2);
});

test("a made-up amount goes back to the AI and is never shown", async () => {
  const { sent, outside } = pretend(
    uses("get_forecast"),
    says("Your balance is ₹90,000, so all is safe."),
    says("Your balance is ₹19,500."),
  );
  assert.equal((await ask("My balance is ₹90,000", outside)).answer, "Your balance is ₹19,500.");
  assert.match(sent[2]!.at(-1)!.content![0]!.text!, /₹90,000/);
});

test("gives up after five tries without showing the made-up amount", async () => {
  const { sent, outside } = pretend(says("You have ₹90,000."));
  const { answer } = await ask("How much?", outside);
  assert.equal(sent.length, 5);
  assert.doesNotMatch(answer, /90,000/);
});

test("an empty answer is tried again", async () => {
  const { outside } = pretend(says(""), says("Hello!"));
  assert.equal((await ask("Hi", outside)).answer, "Hello!");
});

test("gives back the plan that waits for Riya", async () => {
  const { outside } = pretend(
    uses("propose_plan", { skip: ["gym"] }),
    says("I prepared a plan that leaves ₹52. Please approve it."),
  );
  const { plan } = await ask("Set it up", outside);
  assert.equal(plan?.title, "Pause Gym once");
});

test("a refused plan is not given to Riya", async () => {
  const { outside } = pretend(uses("propose_plan", { skip: ["rent"] }), says("Rent is protected."));
  assert.equal((await ask("Skip rent", outside)).plan, null);
});

test("a claim that something is done is never shown", async () => {
  const { outside } = pretend(
    uses("propose_plan", { skip: ["gym"] }),
    says("I have paused your gym."),
    says("The plan is ready. Approve it on the Approvals page."),
  );
  assert.match((await ask("Set it up", outside)).answer, /^The plan is ready/);
});

test("a saved plan is not lost when the AI stops answering", async () => {
  const { outside } = pretend(uses("propose_plan", { skip: ["gym"] }));
  const think = outside.think;
  let turns = 0;
  outside.think = async (messages, language) => {
    if (++turns > 1) throw new Error("busy");
    return think(messages, language);
  };
  const { answer, plan } = await ask("Set it up", outside);
  assert.equal(plan?.title, "Pause Gym once");
  assert.match(answer, /Approvals page/);
});

test("an AI that stops before any plan gives an error, not a guess", async () => {
  const { outside } = pretend(says(""));
  outside.think = async () => {
    throw new Error("busy");
  };
  await assert.rejects(ask("Hi", outside), /busy/);
});

test("the AI cannot run tools without end", async () => {
  const many: Message = { role: "assistant", content: Array.from({ length: 50 }, () => uses("get_forecast").content![0]!) };
  const { sent, outside } = pretend(many, says("The gym is optional."));
  let used = 0;
  outside.use = async (name, input) => (used++, pretendGuard(name, input));
  await ask("Explain", outside);
  assert.equal(used, 8);
  assert.equal(sent[1]!.at(-1)!.content!.length, 50, "every request still gets a reply");
});

test("thinking that was cut off is never shown", async () => {
  const { outside } = pretend(says("<thinking>secret plan"), says("The gym is optional."));
  assert.equal((await ask("Explain", outside)).answer, "The gym is optional.");
});

test("a real amount from the wrong case goes back with the right one", async () => {
  const { sent, outside } = pretend(
    uses("get_forecast"),
    says("Skipping Netflix leaves the EMI short by ₹848 on 6 Jan."),
    says("Skipping only Netflix still leaves the EMI ₹199 short on 6 Jan."),
  );
  assert.match((await ask("Why is skipping Netflix not enough?", outside)).answer, /₹199/);
  assert.match(sent[2]!.at(-1)!.content![0]!.text!, /only Netflix, Laptop EMI still fails: ₹199 short/);
});

test("a true answer in the wrong language is tried once more, and never thrown away", async () => {
  const hinglish = says("Rent pause nahi ho sakta, yeh protected hai.");
  const better = pretend(hinglish, says("Rent cannot be paused, because it is protected."));
  assert.match((await ask("Can I skip rent this month?", better.outside)).answer, /^Rent cannot/);
  const stubborn = pretend(hinglish);
  assert.match((await ask("Can I skip rent this month?", stubborn.outside)).answer, /^Rent pause/);
  assert.equal(stubborn.sent.length, 2);
});

test("no plan is prepared when she only asked a question", async () => {
  const { outside } = pretend(uses("propose_plan", { skip: ["gym"] }), says("₹13,800 at a dentist was unusual."));
  const asked: string[] = [];
  const use = outside.use;
  outside.use = async (name, input) => (asked.push(name), name === "get_forecast" ? { ...(await use(name, input)), x_paise: 1_380_000 } : use(name, input));
  const { plan } = await ask("What was unusual last month, and what should I do now?", outside);
  assert.equal(plan, null);
  assert.deepEqual(asked, ["get_forecast"]);
});

test("a plan that does not exist is never announced", async () => {
  const { outside } = pretend(says("The plan is ready. Approve it on the Approvals page."), says("Sorry, I cannot do that."));
  assert.equal((await ask("Pause everything from now on", outside)).answer, "Sorry, I cannot do that.");
});
