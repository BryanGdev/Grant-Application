import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticateRaisely, decryptRaiselyKey, encryptRaiselyKey, getRaiselyCampaigns } from "./raisely";

const originalKey = process.env.RAISELY_ENCRYPTION_KEY;
afterEach(() => {
  if (originalKey === undefined) delete process.env.RAISELY_ENCRYPTION_KEY;
  else process.env.RAISELY_ENCRYPTION_KEY = originalKey;
  vi.unstubAllGlobals();
});

describe("Raisely credential handling", () => {
  it("encrypts with random IVs and binds ciphertext to its tenant", () => {
    process.env.RAISELY_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
    const first = encryptRaiselyKey("raisely-sk-testkey", "tenant-a");
    const second = encryptRaiselyKey("raisely-sk-testkey", "tenant-a");
    expect(first).not.toEqual(second);
    expect(JSON.stringify(first)).not.toContain("raisely-sk-testkey");
    expect(decryptRaiselyKey(first, "tenant-a")).toBe("raisely-sk-testkey");
    expect(() => decryptRaiselyKey(first, "tenant-b")).toThrow(/decrypt/i);
  });

  it("fails closed without a correctly configured encryption key", () => {
    delete process.env.RAISELY_ENCRYPTION_KEY;
    expect(() => encryptRaiselyKey("key", "tenant")).toThrow(/not configured/i);
  });
});

describe("Raisely read-only API", () => {
  it("authenticates, scopes campaigns to the authenticated organization, and strips private fields", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { organisationUuid: "org-a", isAdmin: true, accessToken: "secret" }, roles: ["ORG_ADMIN"] }))
      .mockResolvedValueOnce(Response.json({ data: [
        { uuid: "campaign-a", organisationUuid: "org-a", name: "Our campaign", status: "ACTIVE", mode: "LIVE", url: "https://example.org", privateKey: "secret" },
        { uuid: "campaign-b", organisationUuid: "org-b", name: "Other campaign" },
      ] }));
    vi.stubGlobal("fetch", fetchMock);
    const campaigns = await getRaiselyCampaigns("raisely-sk-testkey", "org-a");
    expect(campaigns).toEqual([{ uuid: "campaign-a", name: "Our campaign", status: "ACTIVE", mode: "LIVE", url: "https://example.org" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith("https://api.raisely.com/v3/authenticate", expect.objectContaining({ method: "GET", redirect: "error", cache: "no-store" }));
    expect(JSON.stringify(campaigns)).not.toContain("secret");
  });

  it("rejects unverified identities, mismatched organizations, and unsafe links", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: { organisationUuid: "org-a", isAdmin: false }, roles: ["PARTICIPANT"] })));
    await expect(authenticateRaisely("key")).rejects.toThrow(/administrator/);
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ data: { organisationUuid: "org-a", isAdmin: true } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getRaiselyCampaigns("key", "org-b")).rejects.toThrow(/organization has changed/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce(Response.json({ data: { organisationUuid: "org-a", isAdmin: true } }))
      .mockResolvedValueOnce(Response.json({ data: [{ uuid: "1", organisationUuid: "org-a", name: "Campaign", url: "javascript:alert(1)" }] }));
    expect((await getRaiselyCampaigns("key", "org-a"))[0].url).toBeNull();
  });

  it("reports rejected credentials without exposing response content", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("secret error payload", { status: 401 })));
    await expect(authenticateRaisely("key")).rejects.toThrow("Raisely rejected the key or access.");
  });
});
