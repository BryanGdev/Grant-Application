import { 
  BedrockAgentRuntimeClient, 
  InvokeAgentCommand,
  InvokeAgentCommandInput,
} from "@aws-sdk/client-bedrock-agent-runtime";

const client = new BedrockAgentRuntimeClient({
  region: process.env.AWS_REGION || "us-east-1",
});

export interface BedrockAgentInput {
  agentId: string;
  agentAliasId: string;
  sessionId: string;
  inputText: string;
}

export interface BedrockAgentResponse {
  output: string;
  sessionId: string;
  status: "success" | "error";
}

/**
 * Invoke AWS Bedrock Agent for grant discovery and analysis
 */
export async function invokeBedrockAgent(
  input: BedrockAgentInput
): Promise<BedrockAgentResponse> {
  try {
    const params: InvokeAgentCommandInput = {
      agentId: input.agentId,
      agentAliasId: input.agentAliasId,
      sessionId: input.sessionId,
      inputText: input.inputText,
    };

    const command = new InvokeAgentCommand(params);
    const response = await client.send(command);

    // Parse the streaming response
    let output = "";
    if (response.completion) {
      for await (const event of response.completion) {
        if (event.chunk?.bytes) {
          const text = new TextDecoder().decode(event.chunk.bytes);
          output += text;
        }
      }
    }

    return {
      output,
      sessionId: input.sessionId,
      status: "success",
    };
  } catch (error) {
    console.error("Bedrock Agent Error:", error);
    throw new Error(
      `Failed to invoke Bedrock Agent: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * Analyze grant opportunity using Bedrock Agent
 */
export async function analyzeGrantOpportunity(
  grantData: Record<string, any>,
  organizationProfile: Record<string, any>,
  sessionId: string
): Promise<string> {
  const prompt = `Analyze this grant opportunity for fit:
  
Grant: ${JSON.stringify(grantData, null, 2)}

Organization Profile: ${JSON.stringify(organizationProfile, null, 2)}

Provide:
1. Match score (0-100)
2. Key alignment points
3. Potential concerns
4. Recommended next steps`;

  const response = await invokeBedrockAgent({
    agentId: process.env.BEDROCK_AGENT_ID || "",
    agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID || "",
    sessionId,
    inputText: prompt,
  });

  return response.output;
}

/**
 * Generate grant proposal draft using Bedrock Agent
 */
export async function generateProposalDraft(
  grantDetails: Record<string, any>,
  organizationInfo: Record<string, any>,
  sessionId: string
): Promise<string> {
  const prompt = `Generate a grant proposal draft for:

Grant: ${JSON.stringify(grantDetails, null, 2)}

Organization: ${JSON.stringify(organizationInfo, null, 2)}

Include:
1. Executive Summary
2. Statement of Need
3. Project Description
4. Goals and Objectives
5. Timeline
6. Budget Narrative`;

  const response = await invokeBedrockAgent({
    agentId: process.env.BEDROCK_AGENT_ID || "",
    agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID || "",
    sessionId,
    inputText: prompt,
  });

  return response.output;
}

/**
 * Research funder requirements using Bedrock Agent
 */
export async function researchFunderRequirements(
  funderName: string,
  grantType: string,
  sessionId: string
): Promise<string> {
  const prompt = `Research and summarize the requirements for ${funderName}'s ${grantType} grant:

Provide:
1. Eligibility requirements
2. Funding range
3. Application timeline
4. Required documents
5. Key success factors
6. Common rejection reasons`;

  const response = await invokeBedrockAgent({
    agentId: process.env.BEDROCK_AGENT_ID || "",
    agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID || "",
    sessionId,
    inputText: prompt,
  });

  return response.output;
}

export default {
  invokeBedrockAgent,
  analyzeGrantOpportunity,
  generateProposalDraft,
  researchFunderRequirements,
};
