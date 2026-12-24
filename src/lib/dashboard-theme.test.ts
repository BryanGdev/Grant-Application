import { afterEach, describe, expect, it, vi } from "vitest";
import { saveDashboardTheme } from "./dashboard-theme";

afterEach(() => vi.unstubAllGlobals());

describe("dashboard theme preference", () => {
  it("saves the chosen theme and notifies the current tab", () => {
    const setItem = vi.fn();
    const dispatchEvent = vi.fn();
    vi.stubGlobal("localStorage", { setItem });
    vi.stubGlobal("window", { dispatchEvent });

    saveDashboardTheme("dark");

    expect(setItem).toHaveBeenCalledWith("konnectgrant.dashboardTheme", "dark");
    expect(dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "konnectgrant:dashboard-theme" }));
  });

  it("surfaces storage failures rather than pretending the preference was saved", () => {
    vi.stubGlobal("localStorage", { setItem: () => { throw new Error("storage blocked"); } });
    vi.stubGlobal("window", { dispatchEvent: vi.fn() });

    expect(() => saveDashboardTheme("light")).toThrow("storage blocked");
    expect(window.dispatchEvent).not.toHaveBeenCalled();
  });
});
