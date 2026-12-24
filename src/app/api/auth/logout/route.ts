import { NextResponse } from "next/server";
import { clearSession } from "@/lib/accounts";

export async function POST() {
  return clearSession(NextResponse.json({ ok: true }));
}
