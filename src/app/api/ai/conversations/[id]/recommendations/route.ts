import { authorize } from "@/lib/accounts";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";

const CreateRecommendationSchema = z.object({
  grantId: z.string(),
  title: z.string(),
  agency: z.string().optional(),
  estimatedFunding: z.string().optional(),
  deadline: z.string().optional(),
  matchScore: z.number().min(0).max(100),
  matchAnalysis: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: conversationId } = await params;
    const auth = await authorize(req, { permission: "ai_assistant" });
    if (auth.response) return auth.response;
    const userId = auth.user.id;
    const statusFilter = req.nextUrl.searchParams.get("status");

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

      let query = `SELECT * FROM grant_recommendations WHERE conversation_id = $1`;
      const queryParams: string[] = [conversationId];

      if (statusFilter) {
        query += ` AND status = $2`;
        queryParams.push(statusFilter);
      }

      query += ` ORDER BY match_score DESC, created_at DESC`;

      const result = await client.query(query, queryParams);

      return NextResponse.json({
        success: true,
        recommendations: result.rows,
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Get recommendations error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch recommendations" },
      { status: 500 }
    );
  }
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
    const {
      grantId,
      title,
      agency,
      estimatedFunding,
      deadline,
      matchScore,
      matchAnalysis,
    } = CreateRecommendationSchema.parse(body);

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

      // Check if recommendation already exists
      const existingCheck = await client.query(
        `SELECT id FROM grant_recommendations 
         WHERE conversation_id = $1 AND grant_id = $2`,
        [conversationId, grantId]
      );

      if (existingCheck.rows.length > 0) {
        // Update existing recommendation
        const result = await client.query(
          `UPDATE grant_recommendations 
           SET match_score = $3, match_analysis = $4, updated_at = CURRENT_TIMESTAMP
           WHERE conversation_id = $1 AND grant_id = $2
           RETURNING *`,
          [
            conversationId,
            grantId,
            matchScore,
            matchAnalysis ? JSON.stringify(matchAnalysis) : null,
          ]
        );

        return NextResponse.json({
          success: true,
          recommendation: result.rows[0],
        });
      }

      // Insert new recommendation
      const result = await client.query(
        `INSERT INTO grant_recommendations 
         (conversation_id, grant_id, title, agency, estimated_funding, deadline, match_score, match_analysis)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          conversationId,
          grantId,
          title,
          agency || null,
          estimatedFunding || null,
          deadline ? new Date(deadline) : null,
          matchScore,
          matchAnalysis ? JSON.stringify(matchAnalysis) : null,
        ]
      );

      return NextResponse.json(
        {
          success: true,
          recommendation: result.rows[0],
        },
        { status: 201 }
      );
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Create recommendation error:", error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: "Validation failed" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, message: "Failed to create recommendation" },
      { status: 500 }
    );
  }
}

// PATCH to update recommendation status
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: conversationId } = await params;
    const auth = await authorize(req, { permission: "ai_assistant" });
    if (auth.response) return auth.response;
    const userId = auth.user.id;
    const recommendationId = req.nextUrl.searchParams.get("recommendationId");

    if (!recommendationId) {
      return NextResponse.json(
        { success: false, message: "recommendationId parameter required" },
        { status: 400 }
      );
    }

    const body = await req.json();
    const { status } = z
      .object({
        status: z.enum(["pending", "interested", "applied", "awarded"]),
      })
      .parse(body);

    if (status === "applied" || status === "awarded") {
      return NextResponse.json(
        { success: false, message: "Application and award statuses require supporting evidence; use the opportunity pipeline instead." },
        { status: 400 }
      );
    }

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

      const result = await client.query(
        `UPDATE grant_recommendations 
         SET status = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND conversation_id = $3
         RETURNING *`,
        [status, recommendationId, conversationId]
      );

      if (result.rows.length === 0) {
        return NextResponse.json(
          { success: false, message: "Recommendation not found" },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        recommendation: result.rows[0],
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Update recommendation error:", error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: "Validation failed" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, message: "Failed to update recommendation" },
      { status: 500 }
    );
  }
}
