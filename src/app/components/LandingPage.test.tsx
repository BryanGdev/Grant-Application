import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LandingPage from "./LandingPage";

describe("Raisely landing guide", () => {
  it("explains the connection and links to Raisely signup", () => {
    const markup = renderToStaticMarkup(<LandingPage onEnter={() => {}} onSignup={() => {}} />);
    const guide = markup.match(/<section class="kg-section kg-raisely"[\s\S]*?<\/section>/)?.[0];

    expect(guide).toBeDefined();
    expect(guide).toContain('href="https://www.raisely.com/start-free"');
    expect(guide).toContain("Settings &gt; Developers");
    expect(guide).toContain("organization administrator");
    expect(guide).toContain("administrator access");
    expect(guide).toContain("uses it only for read requests");
    expect(guide).toContain("not yet verified with a live Raisely account");
  });
});
