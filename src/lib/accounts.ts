import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { connection, NextResponse } from "next/server";
import { getPool } from "./db";

export const PERMISSIONS = [
  { id: "ai_assistant", label: "AI assistant" },
  { id: "grant_search", label: "Grant search & planner" },
  { id: "grant_studio", label: "Grant studio" },
  { id: "pipeline", label: "Opportunity pipeline" },
  { id: "profile_edit", label: "Edit organization profile" },
] as const;
export type PermissionId = (typeof PERMISSIONS)[number]["id"];
export type Role = "user" | "admin" | "superadmin";
export type PermissionMap = Partial<Record<PermissionId, boolean>>;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  organizationId: string | null;
  organizationName: string | null;
  permissions: Record<PermissionId, boolean>;
  impersonatedBy: { id: string; name: string; email: string } | null;
};

export const SESSION_COOKIE = "gg_session";

const SCHEMA = `
create table if not exists acct_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'active',
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists acct_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  password_hash text not null,
  role text not null default 'user',
  organization_id uuid references acct_organizations(id) on delete set null,
  status text not null default 'active',
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index if not exists acct_users_email_idx on acct_users (lower(email));
create table if not exists acct_events (
  id bigserial primary key,
  user_id uuid,
  organization_id uuid,
  actor_id uuid,
  type text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists acct_events_created_idx on acct_events (created_at);
create table if not exists acct_settings (key text primary key, value text not null);
alter table acct_organizations add column if not exists profile jsonb not null default '{}'::jsonb;
`;

let schemaReady: Promise<void> | undefined;

// Creates the account tables on first use so no manual migration is needed on Aurora.
export function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    const client = await getPool().connect();
    try {
      await client.query("select pg_advisory_lock(727001)");
      try {
        await client.query(SCHEMA);
      } finally {
        await client.query("select pg_advisory_unlock(727001)");
      }
    } finally {
      client.release();
    }
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const result = await getPool().query(text, params);
  return result.rows as T[];
}

let cachedSecret: Uint8Array | undefined;
async function sessionSecret(): Promise<Uint8Array> {
  if (cachedSecret) return cachedSecret;
  let value = process.env.AUTH_SECRET;
  if (!value) {
    // Shared by every server instance through the database, so sessions survive restarts and scaling.
    await ensureSchema();
    const pool = getPool();
    await pool.query("insert into acct_settings (key, value) values ('session_secret', $1) on conflict (key) do nothing", [randomBytes(32).toString("hex")]);
    value = (await pool.query("select value from acct_settings where key = 'session_secret'")).rows[0].value as string;
  }
  cachedSecret = new TextEncoder().encode(value);
  return cachedSecret;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

export function validatePassword(password: string): string | null {
  if (password.length < 10) return "Password must be at least 10 characters.";
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return "Password must include letters and numbers.";
  return null;
}

type Claims = { uid: string; imp?: string };

export async function createSessionToken(claims: Claims, hours: number): Promise<string> {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${hours}h`)
    .sign(await sessionSecret());
}

export async function applySession(response: NextResponse, request: Request, claims: Claims): Promise<NextResponse> {
  const hours = claims.imp ? 2 : 12;
  const secure = request.headers.get("x-forwarded-proto") === "https" || new URL(request.url).protocol === "https:";
  response.cookies.set(SESSION_COOKIE, await createSessionToken(claims, hours), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: hours * 3600 });
  return response;
}

export function clearSession(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

type UserRow = {
  id: string; email: string; name: string; role: Role; status: string; permissions: PermissionMap;
  organization_id: string | null; org_name: string | null; org_status: string | null; org_permissions: PermissionMap | null;
};

const USER_SELECT = `select u.id, u.email, u.name, u.role, u.status, u.permissions, u.organization_id,
  o.name as org_name, o.status as org_status, o.permissions as org_permissions
  from acct_users u left join acct_organizations o on o.id = u.organization_id`;

function isActive(row: UserRow): boolean {
  return row.status === "active" && (row.role === "superadmin" || !row.organization_id || row.org_status === "active");
}

function effectivePermissions(row: UserRow): Record<PermissionId, boolean> {
  const out = {} as Record<PermissionId, boolean>;
  for (const { id } of PERMISSIONS) {
    out[id] = row.role === "superadmin" || (row.permissions?.[id] !== false && row.org_permissions?.[id] !== false);
  }
  return out;
}

export async function getSession(request: Request): Promise<SessionUser | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  let claims: Claims;
  try {
    claims = (await jwtVerify(token, await sessionSecret())).payload as unknown as Claims;
  } catch {
    return null;
  }
  const [row] = await query<UserRow>(`${USER_SELECT} where u.id = $1`, [claims.uid]);
  if (!row || !isActive(row)) return null;
  let impersonatedBy: SessionUser["impersonatedBy"] = null;
  if (claims.imp) {
    const [actor] = await query<UserRow>(`${USER_SELECT} where u.id = $1`, [claims.imp]);
    const allowed = actor && isActive(actor) && (actor.role === "superadmin" || (actor.role === "admin" && actor.organization_id === row.organization_id && row.role === "user"));
    if (!allowed) return null;
    impersonatedBy = { id: actor.id, name: actor.name, email: actor.email };
  }
  return {
    id: row.id, email: row.email, name: row.name, role: row.role,
    organizationId: row.organization_id, organizationName: row.org_name,
    permissions: effectivePermissions(row), impersonatedBy,
  };
}

type AuthResult = { user: SessionUser; response?: undefined } | { user?: undefined; response: NextResponse };

export async function authorize(request: Request, options: { permission?: PermissionId; roles?: Role[] } = {}): Promise<AuthResult> {
  await connection();
  let user: SessionUser | null;
  try {
    user = await getSession(request);
  } catch (error) {
    console.error("Session lookup failed:", error);
    return { response: NextResponse.json({ error: "The account database is unavailable. Try again shortly." }, { status: 503 }) };
  }
  if (!user) return { response: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  if (options.roles && !options.roles.includes(user.role)) return { response: NextResponse.json({ error: "You do not have access to this area." }, { status: 403 }) };
  if (options.permission && !user.permissions[options.permission]) {
    return { response: NextResponse.json({ error: "Your administrator has turned this feature off for your account." }, { status: 403 }) };
  }
  return { user };
}

export async function logEvent(type: string, user: { id?: string | null; organizationId?: string | null } | null, detail: Record<string, unknown> = {}, actorId?: string | null): Promise<void> {
  try {
    await query("insert into acct_events (user_id, organization_id, actor_id, type, detail) values ($1, $2, $3, $4, $5)", [
      user?.id ?? null, user?.organizationId ?? null, actorId ?? null, type, JSON.stringify(detail),
    ]);
  } catch (error) {
    console.error("Event log failed:", error);
  }
}

const attempts = new Map<string, { count: number; resetAt: number }>();
// In-process throttle for sign-in attempts; one instance only sees its own traffic.
export function tooManyAttempts(key: string, limit = 8, windowMs = 15 * 60_000): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

export function dbErrorResponse(error: unknown): NextResponse {
  const e = error as Error & { code?: string };
  console.error("Account database error:", error);
  return NextResponse.json({ error: `The account database is unavailable (${e.code ?? e.message}). Check /api/health/db.` }, { status: 503 });
}

export const USER_COLUMNS = USER_SELECT;
