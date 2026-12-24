import {
  BedrockRuntimeClient,
  ConverseStreamCommand,
} from "@aws-sdk/client-bedrock-runtime";

const client = new BedrockRuntimeClient({
  region: process.env.AWS_REGION || "us-east-1",
});

const DEFAULT_MODEL_ID = process.env.BEDROCK_MODEL_ID || "amazon.nova-pro-v1:0";

export type ChatTurn = { role: "user" | "assistant"; content: string };

/**
 * Stream a reply from Bedrock model using system prompt
 */
export async function* streamReply(
  prompt: string,
  systemPrompt: string,
  modelId: string = DEFAULT_MODEL_ID,
  history: ChatTurn[] = []
) {
  const response = await client.send(
    new ConverseStreamCommand({
      modelId,
      messages: [
        ...history.map((t) => ({ role: t.role, content: [{ text: t.content }] })),
        { role: "user" as const, content: [{ text: prompt }] },
      ],
      system: [{ text: systemPrompt }],
      inferenceConfig: { maxTokens: 2048 },
    })
  );

  if (!response.stream) {
    throw new Error("No stream returned from Bedrock");
  }

  for await (const event of response.stream) {
    const text = event.contentBlockDelta?.delta?.text;
    if (text) {
      yield text;
    }
  }
}

/**
 * Collect full reply from Bedrock model (non-streaming)
 */
export async function getReply(
  prompt: string,
  systemPrompt: string,
  modelId: string = DEFAULT_MODEL_ID,
  history: ChatTurn[] = []
): Promise<string> {
  let fullResponse = "";
  
  for await (const chunk of streamReply(prompt, systemPrompt, modelId, history)) {
    fullResponse += chunk;
  }
  
  return fullResponse;
}

const bedrock = {
  streamReply,
  getReply,
};
export default bedrock;

