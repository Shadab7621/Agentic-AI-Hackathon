import type { ContentBlock, Message, Tool } from "@aws-sdk/client-bedrock-runtime";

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
        "Balance, coming payments, which one fails first, how much is missing, and the smallest fixes.",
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
        "Prepares a plan to skip optional payments once. It waits for Riya's approval. It does not pause anything.",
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

/** The words in this reply. */
export function textOf(reply: Message): string {
  const text = (reply.content ?? []).map((block) => block.text ?? "").join("");
  return text.replace(/<thinking>[\s\S]*?<\/thinking>/g, "").trim();
}

/** 144700 becomes "₹1,447". */
export function rupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN")}`;
}

/**
 * The same data with ready-made rupees, so the AI only has to copy: "left_paise": 5200 becomes "left": "₹52".
 * Leaves out the sentences our code wrote for the screen.
 */
export function forAi(data: unknown): unknown {
  if (Array.isArray(data)) return data.map(forAi);
  if (typeof data !== "object" || data === null) return data;
  return Object.fromEntries(
    Object.entries(data)
      .filter(([name]) => name !== "summary" && name !== "reason")
      .map(([name, value]) =>
        name.endsWith("_paise") && typeof value === "number"
          ? [name.slice(0, -"_paise".length), rupees(value)]
          : [name, forAi(value)],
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
