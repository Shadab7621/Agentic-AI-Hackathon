import { BedrockRuntimeClient, ConverseCommand, type Message } from "@aws-sdk/client-bedrock-runtime";
import { INSTRUCTIONS } from "./prompt.ts";
import { TOOLS } from "./tools.ts";

/** Amazon only offers this model here through its worldwide address. */
const MODEL = "global.amazon.nova-2-lite-v1:0";

const client = new BedrockRuntimeClient({ region: "ap-south-1", maxAttempts: 3 });

/** Sends the conversation to Amazon Nova. */
export async function nova(messages: Message[]): Promise<Message> {
  const answer = await client.send(
    new ConverseCommand({
      modelId: MODEL,
      system: [{ text: INSTRUCTIONS }],
      messages,
      toolConfig: { tools: TOOLS },
      inferenceConfig: { maxTokens: 800, temperature: 0 },
    }),
  );
  const reply = answer.output?.message;
  if (!reply) throw new Error("Nova sent no message");
  return reply;
}
