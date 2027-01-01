import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { ask, type Answer } from "./agent.ts";
import { nova } from "./nova.ts";
import type { Data } from "./tools.ts";

/** What the guard sends: a checked session id and a question of up to 500 letters. */
type Question = { session: string; question: string };

const guard = new LambdaClient({ region: "ap-south-1", maxAttempts: 2 });

/** Calls the AI's own door of the guard, the only one it has permission for. */
async function knock(session: string, method: string, path: string, body?: Data): Promise<Data> {
  const event = {
    version: "2.0",
    routeKey: "$default",
    rawPath: path,
    rawQueryString: "",
    headers: { "content-type": "application/json", "x-session": session },
    requestContext: {
      accountId: "anonymous",
      apiId: "agent",
      domainName: "agent",
      domainPrefix: "agent",
      http: { method, path, protocol: "HTTP/1.1", sourceIp: "127.0.0.1", userAgent: "agent" },
      requestId: "agent",
      routeKey: "$default",
      stage: "$default",
      time: "01/Jan/2027:00:00:00 +0000",
      timeEpoch: 0,
    },
    body: body ? JSON.stringify(body) : undefined,
    isBase64Encoded: false,
  };
  const done = await guard.send(
    new InvokeCommand({ FunctionName: process.env.GUARD, Payload: JSON.stringify(event) }),
  );
  if (done.FunctionError || !done.Payload) throw new Error("The guard did not answer");
  const reply = JSON.parse(new TextDecoder().decode(done.Payload)) as { body: string };
  return JSON.parse(reply.body) as Data;
}

export async function handler({ session, question }: Question): Promise<Answer> {
  return ask(question, {
    think: nova,
    use: async (name, input) => {
      if (name === "get_forecast") return knock(session, "GET", "/forecast");
      if (name === "get_month") return knock(session, "GET", "/month");
      if (name === "propose_plan") return knock(session, "POST", "/actions", { skip: input.skip });
      return { message: "There is no such tool." };
    },
  });
}
