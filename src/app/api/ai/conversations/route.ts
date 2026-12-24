import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/accounts";
import { z } from "zod";
import { getPool } from "@/lib/db";

const CreateConversationSchema = z.object({
  title: z.string().min(1).max(255),
  organizationProfile: z.record(z.string(), z.unknown()).optional(),
  preferences: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, organizationProfile, preferences } = CreateConversationSchema.parse(body);

    // Get user ID from auth (you'll need to implement your auth check)
    const auth = await authorize(req, { permission: "ai_assistant" });
    if (auth.response) return auth.response;
    const userId = auth.user.id;
    const orgId = auth.user.organizationId ?? "none";

    const pool = getPool();
    const client = await pool.connect();

    try {
      // Generate unique session ID for Bedrock
      const bedrockSessionId = `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // Insert conversation
      const result = await client.query(
        `INSERT INTO conversations (user_id, organization_id, title, bedrock_session_id)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [userId, orgId, title, bedrockSessionId]
      );

      const conversation = result.rows[0];

      // Insert conversation settings
      await client.query(
        `INSERT INTO conversation_settings (conversation_id, organization_profile, preferences)
         VALUES ($1, $2, $3)`,
        [
          conversation.id,
          organizationProfile ? JSON.stringify(organizationProfile) : null,
          preferences ? JSON.stringify(preferences) : null,
        ]
      );

      return NextResponse.json(
        {
          success: true,
          conversation: {
            id: conversation.id,
            title: conversation.title,
            bedrockSessionId: conversation.bedrock_session_id,
            createdAt: conversation.created_at,
          },
        },
        { status: 201 }
      );
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Create conversation error:", error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: "Validation failed" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, message: "Failed to create conversation" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req, { permission: "ai_assistant" });
    if (auth.response) return auth.response;
    const userId = auth.user.id;
    const pool = getPool();
    const client = await pool.connect();

    try {
      const result = await client.query(
        `SELECT * FROM conversations 
         WHERE user_id = $1 AND status = 'active'
         ORDER BY created_at DESC`,
        [userId]
      );

      return NextResponse.json({
        success: true,
        conversations: result.rows,
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Get conversations error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch conversations" },
      { status: 500 }
    );
  }
}
