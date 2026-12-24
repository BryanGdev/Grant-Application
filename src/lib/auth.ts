import { createRemoteJWKSet, jwtVerify } from "jose";

let remoteJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function getJwks() {
  const url = process.env.OIDC_JWKS_URL;
  if (!url) throw new Error("OIDC_JWKS_URL is not configured");
  remoteJwks ??= createRemoteJWKSet(new URL(url));
  return remoteJwks;
}

export async function authenticateRequest(request: Request): Promise<string | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const issuer = process.env.OIDC_ISSUER;
  const audience = process.env.OIDC_AUDIENCE;
  if (!token || !issuer || !audience) return null;

  try {
    const { payload } = await jwtVerify(token, getJwks(), { issuer, audience });
    return typeof payload.sub === "string" && payload.sub.length <= 200 ? payload.sub : null;
  } catch {
    return null;
  }
}