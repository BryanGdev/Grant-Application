import { NextResponse } from "next/server";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

// In-process limiter for a single server; production needs a shared store (e.g. Redis) and real auth.
export function demoGuard(request: Request, options: { scope: string; limit: number; ai?: boolean; windowMs?: number }): NextResponse | null {
  if (process.env.NODE_ENV === "production" && process.env.AI_ALLOW_PUBLIC_DEMO !== "true") {
    return NextResponse.json({ error: "This feature requires authenticated access in production." }, { status: 401 });
  }
  if (options.ai && process.env.DEMO_AI_ENABLED !== "true") {
    return NextResponse.json({ error: "AI assistance is disabled. Configure a provider and explicitly enable demo AI first." }, { status: 503 });
  }
  const now = Date.now();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const key = `${options.scope}:${forwarded || "local-demo"}`;
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + (options.windowMs ?? 60_000) });
    return null;
  }
  if (bucket.count >= options.limit) return NextResponse.json({ error: "Request limit reached. Try again shortly." }, { status: 429 });
  bucket.count += 1;
  return null;
}
