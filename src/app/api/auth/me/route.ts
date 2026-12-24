import { connection, NextResponse } from "next/server";
import { getSession } from "@/lib/accounts";

export async function GET(request: Request) {
  await connection();
  try {
    return NextResponse.json({ user: await getSession(request) });
  } catch (error) {
    console.error("Session lookup failed:", error);
    return NextResponse.json({ user: null, error: "The account database is unavailable." }, { status: 503 });
  }
}
