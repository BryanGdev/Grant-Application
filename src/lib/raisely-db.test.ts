import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ query: vi.fn(), tenant: vi.fn() }));
vi.mock("./proposal-workspace-db", () => ({
  withWorkspace: async (tenant: string, run: (client: { query: typeof db.query }) => Promise<unknown>) => {
    db.tenant(tenant);
    return run({ query: db.query });
  },
}));
import { deleteRaiselyConnection, loadRaiselyConnection, saveRaiselyConnection } from "./raisely-db";

describe("Raisely tenant storage", () => {
  beforeEach(() => { vi.clearAllMocks(); db.query.mockResolvedValue({ rows: [] }); });

  it("uses the tenant context and a tenant predicate for reads and deletion", async () => {
    await loadRaiselyConnection("tenant-a");
    await deleteRaiselyConnection("tenant-a");
    expect(db.tenant).toHaveBeenCalledWith("tenant-a");
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("where tenant_id = $1"), ["tenant-a"]);
  });

  it("stores the encrypted credential under the derived tenant", async () => {
    const encrypted = { version: 1 as const, iv: "iv", tag: "tag", ciphertext: "encrypted" };
    await saveRaiselyConnection("tenant-b", encrypted, "raisely-org");
    expect(db.tenant).toHaveBeenCalledWith("tenant-b");
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("insert into acct_raisely_connections"), ["tenant-b", JSON.stringify(encrypted), "raisely-org"]);
  });
});
