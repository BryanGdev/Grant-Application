import { NextResponse } from "next/server";
import { authorize } from "@/lib/accounts";
import { z } from "zod";
import { createSavedSearch, listSavedSearches, loadSavedSearch } from "@/lib/proposal-workspace-db";
import { SavedSearchSchema } from "@/lib/saved-search";

export async function GET(request: Request) {
  const auth = await authorize(request, { permission: "grant_search" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (id !== null) {
      if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid saved search ID." }, { status: 400 });
      const search = await loadSavedSearch(auth.user.organizationId, id);
      if (!search) return NextResponse.json({ error: "Saved search not found." }, { status: 404 });
      return NextResponse.json({ search: SavedSearchSchema.parse(search) });
    }
    const records = await listSavedSearches(auth.user.organizationId);
    return NextResponse.json({ searches: records });
  } catch (error) {
    console.error("Saved searches load failed:", error);
    return NextResponse.json({ error: "Could not load saved searches." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const auth = await authorize(request, { permission: "grant_search" });
  if (auth.response) return auth.response;
  if (!auth.user.organizationId) return NextResponse.json({ error: "This account has no organization." }, { status: 400 });
  const input = await request.json().catch(() => null);
  const parsed = SavedSearchSchema.safeParse(input);
  if (!parsed.success || new TextEncoder().encode(JSON.stringify(input)).byteLength > 1_000_000) return NextResponse.json({ error: "The search results are invalid or too large to save." }, { status: 400 });
  try {
    const record = await createSavedSearch(auth.user.organizationId, parsed.data);
    return NextResponse.json({ saved: { ...record, keyword: parsed.data.keyword } }, { status: 201 });
  } catch (error) {
    console.error("Saved search creation failed:", error);
    return NextResponse.json({ error: "Could not save this search." }, { status: 503 });
  }
}
