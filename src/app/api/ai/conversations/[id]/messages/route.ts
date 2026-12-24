import { authorize } from "@/lib/accounts";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { getReply, type ChatTurn } from "@/lib/bedrock";
import { BEDROCK_SYSTEM_PROMPT } from "@/lib/system-prompt";
import { findWebsite, profileFromWebsite, type ProfileUpdate } from "@/lib/profile-extract";
import { OrganizationContextSchema, organizationContextLines } from "@/lib/ai-assist";
import { findConversationDraft, isProposalTransferRequest, planAssistantAction, prepareConversationSectionTransfer, runAssistantAction, type AssistantTurn } from "@/lib/assistant-tools";
import { AssistantDraftSchema, isSectionTransferRequest, requestedWorkspaceSections, WorkspaceRevisionSchema, type AssistantDraft } from "@/lib/assistant-draft";
import { POST as searchLive } from "@/app/api/grants/live/route";
import { POST as searchCommunity } from "@/app/api/grants/community/route";
import { POST as runStudio } from "@/app/api/ai/studio/route";

const SendMessageSchema = z.object({
  content: z.string().min(1).max(5000),
  metadata: z.record(z.string(), z.unknown()).optional(),
  profile: OrganizationContextSchema.optional(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(30001), draft: AssistantDraftSchema.optional(), workspaceRevision: WorkspaceRevisionSchema.optional() })).max(40).optional(),
  workspaceDraft: AssistantDraftSchema.optional(),
});

function profileSection(profile?: z.infer<typeof OrganizationContextSchema>) {
  const lines = profile ? organizationContextLines(profile) : [];
  if (!lines.length) {
    return `\n\n## USER'S ORGANIZATION PROFILE\nNo Organization Profile exists for this user. In EVERY reply while no profile exists, begin with one short sentence telling the user you don't have their organization details and that creating an Organization Profile (the "Organization profile" page in the app) will let you give accurate, tailored answers. Then answer the actual question as far as you honestly can, and say plainly what you cannot answer without more information. Do not run the questioning framework; ask at most 1-2 questions. Do not invent any facts about their organization.`;
  }
  return `\n\n## USER'S ORGANIZATION PROFILE (user-entered, unverified)\n${lines.join("\n")}\nThese facts are already known: NEVER ask the user for anything listed above. Use them to tailor your answer. Only ask about information that is missing from this profile and truly needed (at most 1-2 questions), and say so plainly if you cannot answer accurately. If key profile fields are blank (e.g. mission, location, budget), suggest they complete their Organization Profile. Do not invent facts about the organization.`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: conversationId } = await params;
    const auth = await authorize(req, { permission: "ai_assistant" });
    if (auth.response) return auth.response;
    const userId = auth.user.id;
    const pool = getPool();
    const client = await pool.connect();

    try {
      // Verify user owns this conversation
      const convoCheck = await client.query(
        `SELECT id FROM conversations WHERE id = $1 AND user_id = $2`,
        [conversationId, userId]
      );

      if (convoCheck.rows.length === 0) {
        return NextResponse.json(
          { success: false, message: "Conversation not found" },
          { status: 404 }
        );
      }

      // Get all messages
      const result = await client.query(
        `SELECT * FROM conversation_messages 
         WHERE conversation_id = $1 
         ORDER BY created_at ASC`,
        [conversationId]
      );

      return NextResponse.json({
        success: true,
        messages: result.rows,
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Get messages error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch messages" },
      { status: 500 }
    );
  }
}

async function answer(req: NextRequest, content: string, profile: z.infer<typeof OrganizationContextSchema> | undefined, history: AssistantTurn[], workspaceDraft?: AssistantDraft) {
  let profileUpdate: ProfileUpdate | null = null;
  let draft: AssistantDraft | undefined;
  let extraPrompt = "";
  const site = findWebsite(content);
  const sectionRequest = workspaceDraft ? requestedWorkspaceSections(content, workspaceDraft) : [];
  if (workspaceDraft && sectionRequest.length && isSectionTransferRequest(content)) {
    if (sectionRequest.length > 1) return { assistantResponse: "Please request one proposal section at a time so I can preserve the other sections.", profileUpdate: null };
    const permission = await authorize(req, { permission: "grant_studio" });
    if (permission.response) {
      const error = z.object({ error: z.string() }).safeParse(await permission.response.json());
      return { assistantResponse: error.success ? error.data.error : "Workspace access could not be verified.", profileUpdate: null };
    }
    const result = prepareConversationSectionTransfer(history, workspaceDraft, sectionRequest[0]);
    return { assistantResponse: result.text, profileUpdate: null, workspaceRevision: result.workspaceRevision };
  }
  const transferProposal = sectionRequest.length === 0 && isProposalTransferRequest(content);
  const plan = transferProposal ? null : sectionRequest.length
    ? { action: "draft" as const, query: "", section: "", funder: "", opportunity: "", fullProposal: false, useWorkspaceDraft: true, target: null, profileUpdate: {} }
    : await planAssistantAction(content, history, Boolean(workspaceDraft));
  if (transferProposal || plan?.action === "transfer") {
    const target = transferProposal ? "proposal" : plan?.target;
    if (!target) return { assistantResponse: "Which workspace should I open the draft in: Proposal workspace or Grant Studio?", profileUpdate: null };
    const permission = await authorize(req, { permission: "grant_studio" });
    if (permission.response) {
      const error = z.object({ error: z.string() }).safeParse(await permission.response.json());
      return { assistantResponse: error.success ? error.data.error : "Workspace access could not be verified.", profileUpdate: null };
    }
    const existing = findConversationDraft(history);
    if (!existing) return { assistantResponse: "I couldn't find the proposal draft in this conversation. Please select the conversation containing it or paste the draft here.", profileUpdate: null };
    if (existing.text.length > 30000) return { assistantResponse: "The draft is too long for the workspace (30,000 characters maximum). Please shorten it before transferring.", profileUpdate: null };
    return { assistantResponse: `Ready to open the existing draft in ${target === "proposal" ? "Proposal workspace" : "Grant Studio"}. Confirm before replacing the current draft.`, profileUpdate: null, draft: existing, transferTarget: target };
  }
  if (!plan) throw new Error("Missing assistant action");
  if (site && (plan.action === "chat" || plan.action === "profile")) {
    try {
      const found = await profileFromWebsite(site);
      const fields = found.update ? Object.entries(found.update).filter(([k]) => k !== "website") : [];
      if (found.update && fields.length) {
        profileUpdate = found.update;
        extraPrompt = `\n\n## WEBSITE ANALYSIS (just performed on ${site}, source: ${found.source === "site" ? "the website itself" : "web search"})\nExtracted fields (JSON): ${JSON.stringify(found.update)}\nTell the user, briefly, what you found, in plain language. Say that an "Apply to Organization Profile" button appears below your message and that nothing is saved until they click it. List what is still missing and cannot come from a website (tax-exempt status, annual budget, staff counts, funding range, contact person) and ask them to provide it or fill it in. Mention that facts came from public pages and should be checked.`;
      } else {
        extraPrompt = `\n\n## WEBSITE ANALYSIS (failed)\nThe user shared ${site} but the site could not be read or had no usable organization information. Say so plainly, do not invent anything, and ask them to describe the organization or paste the About text.`;
      }
    } catch (extractError) {
      console.error("Profile extraction error:", extractError);
      extraPrompt = `\n\n## WEBSITE ANALYSIS (failed)\nThe user shared ${site} but analysis failed. Say so plainly, do not invent anything, and ask them to describe the organization.`;
    }
  }
  if (!(site && (plan.action === "chat" || plan.action === "profile"))) {
    if (plan.action !== "chat") {
      const handlers = { live: searchLive, community: searchCommunity, studio: runStudio };
      const result = await runAssistantAction(plan, content, profile ?? OrganizationContextSchema.parse({}), async (path, body) => {
        const headers = new Headers(req.headers);
        headers.set("content-type", "application/json");
        const request = new Request(req.url, { method: "POST", headers, body: JSON.stringify(body) });
        const response = await handlers[path](request);
        return { ok: response.ok, data: await response.json() };
      }, workspaceDraft);
      return { assistantResponse: result.text, profileUpdate: result.profileUpdate ?? null, draft: result.draft, workspaceRevision: result.workspaceRevision };
    }
  }
  let turns: ChatTurn[] = history.map(({ role, content: text }) => ({ role, content: text }));
  while (turns.length && turns[0].role !== "user") turns = turns.slice(1);
  turns = turns.filter((turn, index) => index === 0 || turn.role !== turns[index - 1].role);
  if (turns.length && turns[turns.length - 1].role === "user") turns.pop();
  const assistantResponse = await getReply(content, BEDROCK_SYSTEM_PROMPT + profileSection(profile) + extraPrompt + "\nNever claim to have searched live sources or updated the app unless a tool result in the conversation explicitly shows it. Offer to search or draft when appropriate.", undefined, turns);
  return { assistantResponse, profileUpdate, draft };
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: conversationId } = await params;
    const auth = await authorize(req, { permission: "ai_assistant" });
    if (auth.response) return auth.response;
    const userId = auth.user.id;

    const body = await req.json();
    const { content, metadata, profile, history: clientHistory, workspaceDraft } = SendMessageSchema.parse(body);

    // The assistant must work even when the database is unreachable: history then comes from the browser.
    const stateless = async (reason?: unknown) => {
      if (reason) console.error("Chat database unavailable, answering without storage:", reason);
      const { assistantResponse, profileUpdate, draft, transferTarget, workspaceRevision } = await answer(req, content, profile, clientHistory ?? [], workspaceDraft);
      return NextResponse.json(
        {
          success: true,
          message: { id: `local-${Date.now()}`, role: "assistant", content: assistantResponse, created_at: new Date().toISOString() },
          profileUpdate,
          draft,
          transferTarget,
          workspaceRevision,
          stored: false,
        },
        { status: 201 }
      );
    };
    if (conversationId.startsWith("local-")) return await stateless();

    let client;
    try {
      client = await getPool().connect();
    } catch (dbError) {
      return await stateless(dbError);
    }

    let history: AssistantTurn[];
    try {
      // Verify user owns this conversation
      const convoResult = await client.query(
        `SELECT id FROM conversations 
         WHERE id = $1 AND user_id = $2 AND status = 'active'`,
        [conversationId, userId]
      );

      if (convoResult.rows.length === 0) {
        return NextResponse.json(
          { success: false, message: "Conversation not found" },
          { status: 404 }
        );
      }

      // Load prior turns (before storing the new message) for multi-turn context
      const historyResult = await client.query(
        `SELECT role, content, metadata FROM conversation_messages
         WHERE conversation_id = $1 AND role IN ('user','assistant')
         ORDER BY created_at DESC LIMIT 20`,
        [conversationId]
      );
      history = historyResult.rows.reverse().map((row: { role: "user" | "assistant"; content: string; metadata: { draft?: unknown; workspaceRevision?: unknown } | null }) => {
        const parsed = AssistantDraftSchema.safeParse(row.metadata?.draft);
        const revision = WorkspaceRevisionSchema.safeParse(row.metadata?.workspaceRevision);
        return { role: row.role, content: row.content, ...(parsed.success ? { draft: parsed.data } : {}), ...(revision.success ? { workspaceRevision: revision.data } : {}) };
      });

      // Store user message
      await client.query(
        `INSERT INTO conversation_messages (conversation_id, role, content, metadata)
         VALUES ($1, $2, $3, $4)`,
        [
          conversationId,
          "user",
          content,
          metadata ? JSON.stringify(metadata) : null,
        ]
      );

    } finally {
      client.release();
    }

    const { assistantResponse, profileUpdate, draft, transferTarget, workspaceRevision } = await answer(req, content, profile, history, workspaceDraft);
    const messageResult = await getPool().query(
        `INSERT INTO conversation_messages (conversation_id, role, content, metadata)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [conversationId, "assistant", assistantResponse, JSON.stringify({ profileUpdate, draft, workspaceRevision })]
      );

    await getPool().query(
        `UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [conversationId]
      );

    return NextResponse.json(
        {
          success: true,
          message: messageResult.rows[0],
          profileUpdate,
          draft,
          transferTarget,
          workspaceRevision,
        },
        { status: 201 }
      );
  } catch (error) {
    console.error("Send message error:", error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: "Validation failed" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, message: "Failed to send message" },
      { status: 500 }
    );
  }
}
