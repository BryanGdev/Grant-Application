import { NextRequest, NextResponse } from "next/server";
import { 
  invokeBedrockAgent, 
  analyzeGrantOpportunity,
  generateProposalDraft,
  researchFunderRequirements,
} from "@/lib/bedrock";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, sessionId, ...params } = body;

    if (!process.env.BEDROCK_AGENT_ID) {
      return NextResponse.json(
        { error: "Bedrock Agent ID not configured" },
        { status: 500 }
      );
    }

    let result: string;

    switch (action) {
      case "analyze-grant":
        result = await analyzeGrantOpportunity(
          params.grantData,
          params.organizationProfile,
          sessionId
        );
        break;

      case "generate-proposal":
        result = await generateProposalDraft(
          params.grantDetails,
          params.organizationInfo,
          sessionId
        );
        break;

      case "research-funder":
        result = await researchFunderRequirements(
          params.funderName,
          params.grantType,
          sessionId
        );
        break;

      case "invoke":
        result = (
          await invokeBedrockAgent({
            agentId: process.env.BEDROCK_AGENT_ID,
            agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID || "TSTALIASID",
            sessionId,
            inputText: params.inputText,
          })
        ).output;
        break;

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }

    return NextResponse.json(
      { 
        success: true, 
        result,
        sessionId 
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Bedrock API Error:", error);
    return NextResponse.json(
      { 
        error: error instanceof Error ? error.message : "Internal server error",
        success: false 
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { message: "Bedrock AI Agent API", status: "ready" },
    { status: 200 }
  );
}
