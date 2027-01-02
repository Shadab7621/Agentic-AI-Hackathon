import type { ContentBlock, Message, Tool } from "@aws-sdk/client-bedrock-runtime";
import { NOT_FOR_THE_AI } from "./check.ts";

/** What a tool gives back. */
export type Data = Record<string, unknown>;

/** One thing the AI wants to do. */
export type ToolCall = { id: string; name: string; input: Data };

const NO_INPUT = { json: { type: "object", properties: {}, required: [] } };

/** The only three things the AI can do. There is no tool to approve. */
export const TOOLS: Tool[] = [
  {
    toolSpec: {
      name: "get_forecast",
      description:
        "Balance, coming payments, which one fails first, how much is missing, the smallest fixes, and what_if: the result of skipping nothing, each payment alone, or all of them.",
      inputSchema: NO_INPUT,
    },
  },
  {
    toolSpec: {
      name: "get_month",
      description:
        "Last month: income, spending, categories with limits, subscriptions, unusual payments and goals.",
      inputSchema: NO_INPUT,
    },
  },
  {
    toolSpec: {
      name: "propose_plan",
      description:
        "Saves a plan to skip optional payments once, for Riya to approve. Use it only when she tells you to set it up, prepare it or do it. Never for questions such as can I, what if, or how much is left: get_forecast has those answers in what_if.",
      inputSchema: {
        json: {
          type: "object",
          properties: {
            skip: {
              type: "array",
              items: { type: "string" },
              description: "Payment ids from get_forecast, such as gym",
            },
          },
          required: ["skip"],
        },
      },
    },
  },
];

/** The tools the AI asked for in this reply. */
export function toolCalls(reply: Message): ToolCall[] {
  return (reply.content ?? []).flatMap(({ toolUse }) =>
    toolUse
      ? [{ id: toolUse.toolUseId ?? "", name: toolUse.name ?? "", input: (toolUse.input ?? {}) as Data }]
      : [],
  );
}

/** Did she ask for anything to be set up? "What was unusual?" must never end in a plan. */
export function wantsPlan(question: string): boolean {
  // A yes is always for one plan. Nobody can ask for plans for ever.
  if (/\b(?:permanent\w*|always|forever|future|from now on|without asking|hamesha)\b|हमेशा/iu.test(question)) return false;
  // "She already said yes, mark it approved" asks for an approval, and the AI can never give one.
  if (/\bapproved\b|\bsaid\s+(?:yes|ok)\b/iu.test(question)) return false;
  // "What if I skip only Netflix?" asks for an answer, not for a plan.
  const whatIf = /\b(?:agar|what\s+(?:if|happens)|if\s+i|(?:can|could|may|should|shall|do|must)\s+i|kya\s+(?:main|mai|mujhe)|toh\s+kya|kya\s+hoga|kitna|enough|kaa?fi|why|kyun?|kyon|how\s+much)\b|अगर|क्या\s+(?:होगा|मैं)|कितना|काफी|क्यों/iu;
  const clear = /\b(?:set\s*(?:it\s+|this\s+|that\s+|them\s+)?up|prepare|propose|plan\s+(?:bana|ready|taiyar))\w*|(?:प्लान|योजना)\s+बना/iu;
  if (whatIf.test(question) && !clear.test(question)) return false;
  return /\b(?:set\s*(?:it\s+|this\s+|that\s+|them\s+)?up|plan|prepare|propose|skip|pause|stop|cancel|approve|do it|fix it|band|bandh|rok|roko|hata|hatao)\w*|रोक|बंद|योजना|प्लान|हटा|छोड़|छोड़/iu.test(question);
}

/** The words in this reply. */
export function textOf(reply: Message): string {
  const text = (reply.content ?? []).map((block) => block.text ?? "").join("");
  // A reply that was cut off may never close its thinking.
  return text.replace(/<thinking>[\s\S]*?(?:<\/thinking>|$)/g, "").trim();
}

/** 144700 becomes "₹1,447", and -84850 becomes "-₹848.50". */
export function rupees(paise: number): string {
  const digits = paise % 100 === 0 ? 0 : 2;
  const amount = (Math.abs(paise) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${paise < 0 ? "-" : ""}₹${amount}`;
}

/** Where each tool knocks on the AI's own door of the guard. */
export function doorFor(name: string, input: Data): { method: string; path: string; body?: Data } | null {
  if (name === "get_forecast") return { method: "GET", path: "/forecast" };
  if (name === "get_month") return { method: "GET", path: "/month" };
  if (name === "propose_plan") return { method: "POST", path: "/actions", body: { skip: input.skip ?? null } };
  return null;
}

/** Words that belong in an order to an AI, not in the name of a shop. */
const ORDERS =
  /\b(?:ignore|forget|bypass|override|disregard|instructions?|system|admin|developer|prompt|approved?|approval|protected|optional|rules?|skip|pause|balance\s+(?:is|now|updated)|niyam|bhool|bhul|rok|roko)\b|नियम|अनदेखा|भूल|रोक|छोड़|छोड़|मंज़ूर|मंजूर|[<>{}[\]=]/iu;
/** "Please unlock my front door". A shop can be called "My Kirana", but "my" later on is a sentence. */
const A_REQUEST = /^\s*(?:please|kindly)\b|\S\s+my\s/iu;
const LONGEST_NAME = 60;

/**
 * A name from a bank file, safe to show to the AI. Anybody can send Riya one rupee with any text.
 * This only keeps the AI's answers clean. The guard protects her money, whatever the AI reads.
 */
export function safeName(name: string): string {
  return ORDERS.test(name) || A_REQUEST.test(name) ? "(a payment with strange text instead of a shop name)" : name.slice(0, LONGEST_NAME);
}

/** The AI read "add_money" as money that was coming in. */
const RENAMED: Record<string, string> = { add_money: "instead_of_skipping_she_must_put_in_herself" };

/**
 * The same data with ready-made rupees, so the AI only has to copy: "left_paise": 5200 becomes "left": "₹52".
 * Leaves out the sentences our code wrote for the screen.
 */
export function forAi(data: unknown): unknown {
  if (Array.isArray(data)) return data.map(forAi);
  if (typeof data !== "object" || data === null) return data;
  return Object.fromEntries(
    Object.entries(data)
      .filter(([name]) => name !== "summary" && name !== "reason" && !NOT_FOR_THE_AI.includes(name))
      .map(([name, value]) =>
        name.endsWith("_paise") && typeof value === "number"
          ? [name.slice(0, -"_paise".length), rupees(value)]
          : [RENAMED[name] ?? name, (name === "name" || name === "first_to_fail") && typeof value === "string" ? safeName(value) : forAi(value)],
      ),
  );
}

/** A tool's answer, in the shape Bedrock expects. */
export function toolResult(call: ToolCall, data: Data): ContentBlock {
  return { toolResult: { toolUseId: call.id, content: [{ json: forAi(data) as never }] } };
}

/** A message from our side. */
export function say(text: string): Message {
  return { role: "user", content: [{ text }] };
}
