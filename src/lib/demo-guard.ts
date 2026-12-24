import { NextResponse } from "next/server";
import { authorize, logEvent, type PermissionId } from "./accounts";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

// In-process limiter for a single server; production needs a shared store (e.g. Redis) and per-user keys.
export async function demoGuard(request: Request, options: { scope: string; limit: number; permission: PermissionId; ai?: boolean; windowMs?: number }): Promise<NextResponse | null> {
  const auth = await authorize(request, { permission: options.permission });
  if (auth.response) return auth.response;
  if (options.ai && process.env.DEMO_AI_ENABLED !== "true") {
    return NextResponse.json({ error: "AI assistance is disabled. Configure a provider and explicitly enable demo AI first." }, { status: 503 });
  }
  const now = Date.now();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const key = `${options.scope}:${auth.user.id}:${forwarded || "local"}`;
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + (options.windowMs ?? 60_000) });
    void logEvent("feature_" + options.scope, auth.user, {}, auth.user.impersonatedBy?.id);
    return null;
  }
  if (bucket.count >= options.limit) return NextResponse.json({ error: "Request limit reached. Try again shortly." }, { status: 429 });
  bucket.count += 1;
  void logEvent("feature_" + options.scope, auth.user, {}, auth.user.impersonatedBy?.id);
  return null;
}
