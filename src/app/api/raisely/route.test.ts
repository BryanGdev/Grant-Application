import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), load: vi.fn(), save: vi.fn(), remove: vi.fn(), authenticate: vi.fn(), encrypt: vi.fn(), decrypt: vi.fn(), campaigns: vi.fn() }));
vi.mock("@/lib/accounts", () => ({ authorize: mocks.authorize }));
vi.mock("@/lib/raisely-db", () => ({ loadRaiselyConnection: mocks.load, saveRaiselyConnection: mocks.save, deleteRaiselyConnection: mocks.remove }));
vi.mock("@/lib/raisely", () => ({
  authenticateRaisely: mocks.authenticate, encryptRaiselyKey: mocks.encrypt, decryptRaiselyKey: mocks.decrypt, getRaiselyCampaigns: mocks.campaigns,
  RaiselyError: class RaiselyError extends Error { status = 503; },
}));
import { DELETE, GET, PUT } from "./route";

const user = { id: "user", organizationId: "session-tenant", role: "admin", impersonatedBy: null };
function write(method: string, body?: object, origin = "https://app.example.org") {
  return new Request("https://app.example.org/api/raisely", { method, headers: { origin, host: "app.example.org", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
}

describe("Raisely connection API", () => {
  beforeEach(() => {
    vi.clearAllMocks(); mocks.authorize.mockResolvedValue({ user }); mocks.load.mockResolvedValue(null);
    mocks.encrypt.mockReturnValue({ version: 1, iv: "iv", tag: "tag", ciphertext: "encrypted" });
    mocks.authenticate.mockResolvedValue("raisely-org");
  });

  it("restricts access to organization admins and never returns stored credentials", async () => {
    mocks.load.mockResolvedValue({ credential: { ciphertext: "sensitive" }, raisely_organization_id: "org", updated_at: new Date("2026-01-01") });
    const response = await GET(new Request("https://app.example.org/api/raisely"));
    expect(mocks.authorize).toHaveBeenCalledWith(expect.any(Request), { roles: ["admin", "superadmin"] });
    expect(mocks.load).toHaveBeenCalledWith("session-tenant");
    expect(await response.json()).toEqual({ connected: true, updatedAt: "2026-01-01T00:00:00.000Z" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    mocks.authorize.mockResolvedValue({ response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await GET(new Request("https://app.example.org/api/raisely"))).status).toBe(403);
  });

  it("validates the key and stores only ciphertext under the session tenant", async () => {
    const response = await PUT(write("PUT", { key: "raisely-sk-example", authorized: true }));
    expect(response.status).toBe(200);
    expect(mocks.authenticate).toHaveBeenCalledWith("raisely-sk-example");
    expect(mocks.save).toHaveBeenCalledWith("session-tenant", expect.objectContaining({ ciphertext: "encrypted" }), "raisely-org");
    expect(JSON.stringify(await response.json())).not.toContain("raisely-sk-example");
  });

  it("rejects cross-origin, impersonated, and browser-selected tenant writes", async () => {
    expect((await PUT(write("PUT", { key: "raisely-sk-example", authorized: true }, "https://evil.example"))).status).toBe(403);
    expect((await PUT(write("PUT", { key: "raisely-sk-example", authorized: true, tenantId: "other" }))).status).toBe(400);
    mocks.authorize.mockResolvedValue({ user: { ...user, impersonatedBy: { id: "actor" } } });
    expect((await DELETE(write("DELETE"))).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("decrypts only on an explicit campaign request and never returns the key", async () => {
    mocks.load.mockResolvedValue({ credential: { ciphertext: "encrypted" }, raisely_organization_id: "org" });
    mocks.decrypt.mockReturnValue("raisely-sk-secret");
    mocks.campaigns.mockResolvedValue([{ uuid: "campaign", name: "Fundraiser", status: null, mode: null, url: null }]);
    const response = await GET(new Request("https://app.example.org/api/raisely?campaigns=1&tenantId=other"));
    expect(mocks.decrypt).toHaveBeenCalledWith({ ciphertext: "encrypted" }, "session-tenant");
    expect(mocks.campaigns).toHaveBeenCalledWith("raisely-sk-secret", "org");
    expect(JSON.stringify(await response.json())).not.toContain("raisely-sk-secret");
  });
});
