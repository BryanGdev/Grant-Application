import { authorize } from "@/lib/accounts";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";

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

      const result = await client.query(
        `SELECT * FROM conversation_documents 
         WHERE conversation_id = $1 
         ORDER BY created_at DESC`,
        [conversationId]
      );

      return NextResponse.json({
        success: true,
        documents: result.rows,
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Get documents error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch documents" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorize(req, { permission: "ai_assistant" });
  if (auth.response) return auth.response;
  return NextResponse.json(
    { success: false, message: "Assistant document uploads are not available. No file was stored." },
    { status: 503 }
  );
}

// DELETE document
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: conversationId } = await params;
    const auth = await authorize(req, { permission: "ai_assistant" });
    if (auth.response) return auth.response;
    const userId = auth.user.id;
    const documentId = req.nextUrl.searchParams.get("documentId");

    if (!documentId) {
      return NextResponse.json(
        { success: false, message: "documentId parameter required" },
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
        `DELETE FROM conversation_documents 
         WHERE id = $1 AND conversation_id = $2
         RETURNING s3_key, s3_bucket`,
        [documentId, conversationId]
      );

      if (result.rows.length === 0) {
        return NextResponse.json(
          { success: false, message: "Document not found" },
          { status: 404 }
        );
      }

      // Note: You'll need to implement S3 deletion separately
      // const { s3_key, s3_bucket } = result.rows[0];
      // await deleteFromS3(s3_bucket, s3_key);

      return NextResponse.json({
        success: true,
        message: "Document deleted successfully",
      });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Delete document error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to delete document" },
      { status: 500 }
    );
  }
}
