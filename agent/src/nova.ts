import { BedrockRuntimeClient, ConverseCommand, type Message } from "@aws-sdk/client-bedrock-runtime";
import { SPEAK, type Language } from "./language.ts";
import { INSTRUCTIONS } from "./prompt.ts";
import { TOOLS } from "./tools.ts";

/** Amazon only offers this model here through its worldwide address. */
const MODEL = "global.amazon.nova-2-lite-v1:0";

/** Two tries and 15 seconds each, so that one question cannot use up the whole minute. */
const client = new BedrockRuntimeClient({ region: "ap-south-1", maxAttempts: 2 });
const WAIT = 15_000;

/** Sends the conversation to Amazon Nova. */
export async function nova(messages: Message[], language: Language): Promise<Message> {
  const answer = await client.send(
    new ConverseCommand({
      modelId: MODEL,
      system: [{ text: INSTRUCTIONS }, { text: SPEAK[language] }],
      messages,
      toolConfig: { tools: TOOLS },
      inferenceConfig: { maxTokens: 800, temperature: 0 },
    }),
    { abortSignal: AbortSignal.timeout(WAIT) },
  );
  const reply = answer.output?.message;
  if (!reply) throw new Error("Nova sent no message");
  return reply;
}
