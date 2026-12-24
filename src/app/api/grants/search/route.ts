import { NextResponse } from "next/server";
import { z } from "zod";
import { searchGrantsGov } from "@/lib/grants-gov";
import { authenticateRequest } from "@/lib/auth";
import { withTenantContext } from "@/lib/db";

const SearchRequest = z.object({ keyword: z.string().trim().min(2).max(160) });
const TenantId = z.string().uuid();

export async function POST(request: Request) {
  const userId = await authenticateRequest(request);
  if (!userId) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const body = SearchRequest.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Enter a search phrase between 2 and 160 characters" }, { status: 400 });

  const tenantId = TenantId.safeParse(request.headers.get("x-tenant-id"));
  if (!tenantId.success) return NextResponse.json({ error: "A valid X-Tenant-Id is required" }, { status: 400 });

  try {
    await withTenantContext(userId, tenantId.data, async () => undefined);
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_MEMBERSHIP_REQUIRED") {
      return NextResponse.json({ error: "Active organization membership required" }, { status: 403 });
    }
    console.error("Aurora membership check failed", { tenantId: tenantId.data, error });
    return NextResponse.json({ error: "Organization access could not be verified" }, { status: 503 });
  }

  try {
    const opportunities = await searchGrantsGov(body.data.keyword);
    return NextResponse.json({ opportunities, provenance: { source: "Grants.gov", retrievedAt: new Date().toISOString(), query: body.data.keyword } });
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_MEMBERSHIP_REQUIRED") {
      return NextResponse.json({ error: "Active organization membership required" }, { status: 403 });
    }
    if (error instanceof Error && error.message.startsWith("Grants.gov returned")) {
      console.error("Grants.gov search failed", { tenantId: tenantId.data, error });
      return NextResponse.json({ error: "The official grant source is temporarily unavailable. No results were assumed." }, { status: 502 });
    }
    if (error instanceof Error && error.message.includes("unexpected response format")) {
      console.error("Grants.gov response format changed", { tenantId: tenantId.data });
      return NextResponse.json({ error: "The official grant source returned data in an unsupported format." }, { status: 502 });
    }
    console.error("Aurora tenant-scoped grant search failed", { tenantId: tenantId.data, error });
    return NextResponse.json({ error: "Organization access could not be verified" }, { status: 503 });
  }
}