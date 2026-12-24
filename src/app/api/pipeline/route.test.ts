import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ authorize: vi.fn(), load: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/accounts", () => ({ authorize: mocks.authorize }));
vi.mock("@/lib/pipeline-db", () => ({
  loadPipeline: mocks.load, savePipeline: mocks.save,
  PipelineValidationError: class PipelineValidationError extends Error {},
}));
import { GET, PUT } from "./route";

describe("pipeline API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorize.mockResolvedValue({ user: { organizationId: "session-tenant" } });
  });

  it("uses the authenticated organization, not a browser-supplied tenant", async () => {
    mocks.load.mockResolvedValue({ items: [], version: 0 });
    const response = await GET(new Request("http://localhost/api/pipeline?tenantId=other"));
    expect(response.status).toBe(200);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.any(Request), { permission: "pipeline" });
    expect(mocks.load).toHaveBeenCalledWith("session-tenant");
  });

  it("reports conflicting updates without overwriting", async () => {
    mocks.save.mockResolvedValue(null);
    const request = new Request("http://localhost/api/pipeline", { method: "PUT", body: JSON.stringify({ items: [], version: 1 }) });
    expect((await PUT(request)).status).toBe(409);
    expect(mocks.save).toHaveBeenCalledWith("session-tenant", [], 1);
  });

  it("rejects tenant overrides in the update body", async () => {
    const request = new Request("http://localhost/api/pipeline", { method: "PUT", body: JSON.stringify({ items: [], version: 0, tenantId: "other" }) });
    expect((await PUT(request)).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
