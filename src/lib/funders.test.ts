import { beforeEach, describe, expect, it } from "vitest";
import { OrganizationContextSchema } from "./ai-assist";
import { classifyFunder, clearFunderCache, findFunderProspects, funderQueries, localTokens } from "./funders";

const profile = (over: Record<string, unknown> = {}) => OrganizationContextSchema.parse({
  states: ["Kentucky"], geography: "Harlan County, Kentucky", localAreas: "Harlan County; Evarts", populationGroups: ["youth"], ...over,
});

const rows = [
  { ein: 1, name: "Harlan County Community Foundation", city: "Harlan", state: "KY", ntee_code: "S99" },
  { ein: 2, name: "Carrie Community Foundation", city: "Carrie", state: "KY", ntee_code: "S20" },
  { ein: 3, name: "Community Fire Foundation", city: "Taylorsville", state: "KY", ntee_code: "M99" },
  { ein: 4, name: "United Way of Southeast Kentucky", city: "Pineville", state: "KY", ntee_code: "T70" },
  { ein: 5, name: "Kentucky Women's Giving Fund", city: "Lexington", state: "KY", ntee_code: "T31" },
  { ein: 6, name: "Smith Family Foundation", city: "Louisville", state: "KY", ntee_code: "T20" },
];

function fakeFetch(calls: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("search.json")) return new Response(JSON.stringify({ organizations: rows }), { status: 200 });
    return new Response(JSON.stringify({ organization: {}, filings_with_data: [{ tax_prd_yr: 2023, totrevenue: 298758, totassetsend: 429417, pdf_url: "https://example.test/f.pdf" }] }), { status: 200 });
  }) as typeof fetch;
}

beforeEach(() => clearFunderCache());

describe("funder classification and queries", () => {
  it("recognises grantmaking organizations and rejects look-alikes", () => {
    expect(classifyFunder("Harlan County Community Foundation", "S99")).toBe("community_foundation");
    expect(classifyFunder("United Way of Southeast Kentucky", "T70")).toBe("united_way");
    expect(classifyFunder("Smith Family Foundation", "T20")).toBe("foundation");
    expect(classifyFunder("Community Fire Foundation", "M99")).toBeNull();
  });

  it("derives local search terms from the service area and drops state names", () => {
    expect(localTokens(profile())).toEqual(expect.arrayContaining(["harlan", "evarts"]));
    expect(localTokens(profile())).not.toContain("kentucky");
    expect(funderQueries(profile())).toEqual(expect.arrayContaining(["community foundation", "united way", "harlan foundation"]));
  });
});

describe("findFunderProspects", () => {
  it("returns real-looking local funders first, with financial context, and never a non-grantmaker", async () => {
    const { prospects } = await findFunderProspects(profile(), {}, fakeFetch());
    const names = prospects.map((item) => item.name);
    expect(names[0]).toBe("Harlan County Community Foundation");
    expect(prospects[0]).toMatchObject({ scope: "local", assets: 429417, taxYear: 2023, kind: "community_foundation" });
    expect(names).not.toContain("Community Fire Foundation");
  });

  it("hides funders whose name shows a population focus the organization does not serve", async () => {
    const result = await findFunderProspects(profile(), {}, fakeFetch());
    expect(result.prospects.map((item) => item.name)).not.toContain("Kentucky Women's Giving Fund");
    expect(result.hidden).toBe(1);
  });

  it("keeps a group-focused funder when the organization does serve that group", async () => {
    const result = await findFunderProspects(profile({ populationGroups: ["women_girls"] }), {}, fakeFetch());
    expect(result.prospects.map((item) => item.name)).toContain("Kentucky Women's Giving Fund");
  });

  it("searches only the states the organization serves, and nothing without a state", async () => {
    const calls: string[] = [];
    await findFunderProspects(profile(), {}, fakeFetch(calls));
    expect(calls.filter((url) => url.includes("search.json")).every((url) => url.includes("state%5Bid%5D=KY"))).toBe(true);
    expect((await findFunderProspects(profile({ states: [], geography: "", localAreas: "" }), {}, fakeFetch())).prospects).toEqual([]);
  });

  it("survives a failing upstream without fabricating results", async () => {
    const failing = (async () => new Response("nope", { status: 503 })) as typeof fetch;
    expect((await findFunderProspects(profile(), {}, failing)).prospects).toEqual([]);
  });
});
