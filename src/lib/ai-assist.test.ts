import { describe, expect, it } from "vitest";
import { AiAssistRequestSchema, OrganizationContextSchema, ProposalAssistResultSchema, SearchAssistResultSchema, organizationContextLines, providerFailure } from "./ai-assist";

describe("AI assist contracts", () => {
  it("rejects oversized proposal context and invalid empty queries", () => {
    expect(AiAssistRequestSchema.safeParse({ action: "search", query: "", profile: {} }).success).toBe(false);
    expect(AiAssistRequestSchema.safeParse({ action: "proposal", mode: "draft", section: "x", currentDraft: "x".repeat(12001), profile: {} }).success).toBe(false);
  });

  it("labels organizational assertions as user-provided context", () => {
    const profile = OrganizationContextSchema.parse({ mission: "Mentor youth", taxStatus: "Verified" });
    const lines = organizationContextLines(profile).join("\n");
    expect(lines).toContain("Mission (user-provided): Mentor youth");
    expect(lines).toContain("Tax status (user-provided, not verified): Verified");
    expect(lines).not.toContain("private@example.org");
  });

  it("rejects private contact details instead of sending them to AI", () => {
    expect(OrganizationContextSchema.safeParse({ mission: "Mentor youth", contactEmail: "private@example.org" }).success).toBe(false);
  });

  it("requires structured uncertainty and evidence fields in model results", () => {
    expect(SearchAssistResultSchema.safeParse({ searchQuery: "youth mentoring", geography: "Kentucky", fundingMin: null, fundingMax: 100000, deadlineDays: 90, categories: [], funderTypes: ["foundation"], rationale: "Profile fit", uncertainties: [] }).success).toBe(true);
    expect(ProposalAssistResultSchema.safeParse({ draft: "Draft narrative", factReferences: ["mission"], questions: [], notes: [] }).success).toBe(true);
    expect(ProposalAssistResultSchema.safeParse({ draft: "Draft narrative", factReferences: ["mission"] }).success).toBe(false);
  });

  it("maps provider quota and credential errors without exposing provider response details", () => {
    expect(providerFailure(429).status).toBe(503);
    expect(providerFailure(429).error).toContain("usage quota");
    expect(providerFailure(401).error).toContain("AI_API_KEY");
    expect(providerFailure(500).status).toBe(502);
  });
});