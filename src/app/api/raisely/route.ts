import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/accounts";
import { authenticateRaisely, decryptRaiselyKey, encryptRaiselyKey, getRaiselyCampaigns, RaiselyError } from "@/lib/raisely";
import { deleteRaiselyConnection, loadRaiselyConnection, saveRaiselyConnection } from "@/lib/raisely-db";

const noCache = { "Cache-Control": "no-store" };
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: noCache });

async function admin(request: Request): Promise<{ response: NextResponse; organizationId?: never } | { response?: undefined; organizationId: string }> {
  const auth = await authorize(request, { roles: ["admin", "superadmin"] });
  if (auth.response) return { response: auth.response };
  if (!auth.user.organizationId) return { response: reply({ error: "This account has no organization." }, 400) };
  if (auth.user.impersonatedBy) return { response: reply({ error: "Raisely connections are unavailable during impersonation." }, 403) };
  return { organizationId: auth.user.organizationId };
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host.toLowerCase() === host.toLowerCase(); } catch { return false; }
}

function errorResponse(error: unknown) {
  if (error instanceof RaiselyError) return reply({ error: error.message }, error.status);
  console.error("Raisely connection operation failed.");
  return reply({ error: "Could not access the Raisely connection. Try again later." }, 503);
}

export async function GET(request: Request) {
  const auth = await admin(request);
  if (auth.response) return auth.response;
  try {
    const connection = await loadRaiselyConnection(auth.organizationId);
    if (!connection) return reply({ connected: false });
    if (new URL(request.url).searchParams.get("campaigns") !== "1") {
      return reply({ connected: true, updatedAt: connection.updated_at });
    }
    const token = decryptRaiselyKey(connection.credential, auth.organizationId);
    const campaigns = await getRaiselyCampaigns(token, connection.raisely_organization_id);
    return reply({ connected: true, campaigns, retrievedAt: new Date().toISOString() });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  const auth = await admin(request);
  if (auth.response) return auth.response;
  if (!sameOrigin(request)) return reply({ error: "Invalid request origin." }, 403);
  const origin = new URL(request.headers.get("origin")!);
  if (origin.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) {
    return reply({ error: "A secure HTTPS connection is required to connect Raisely." }, 400);
  }
  const parsed = z.object({
    key: z.string().trim().min(1).max(512).regex(/^raisely-sk-[A-Za-z0-9_-]+$/),
    authorized: z.literal(true),
  }).strict().safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Enter a valid Raisely campaign private key and confirm authorization." }, 400);
  try {
    const credential = encryptRaiselyKey(parsed.data.key, auth.organizationId);
    const organization = await authenticateRaisely(parsed.data.key);
    await saveRaiselyConnection(auth.organizationId, credential, organization);
    return reply({ connected: true });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  const auth = await admin(request);
  if (auth.response) return auth.response;
  if (!sameOrigin(request)) return reply({ error: "Invalid request origin." }, 403);
  try {
    await deleteRaiselyConnection(auth.organizationId);
    return reply({ connected: false });
  } catch (error) { return errorResponse(error); }
}
