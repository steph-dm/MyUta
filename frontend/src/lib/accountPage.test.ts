import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const root = document.documentElement;
const replace = vi.fn();
const hidden = () => root.style.visibility === "hidden" && root.style.opacity === "0";

describe("leaving a page of the previous account", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    replace.mockClear();
    vi.stubGlobal("location", { pathname: "/songs", search: "?q=1", replace });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    root.removeAttribute("style");
  });

  it("hides the page at once and keeps it hidden until the new one is there", async () => {
    const { leavePage, showPage } = await import("./accountPage");
    leavePage("/login");
    expect(replace).toHaveBeenCalledWith("/login");
    expect(hidden()).toBe(true);
    showPage(); // e.g. pageshow of a page restored by Back
    expect(hidden()).toBe(true);
  });

  it("tries again when the navigation was cancelled", async () => {
    const { leavePage } = await import("./accountPage");
    leavePage("/login");
    leavePage("/dashboard"); // the first reason wins; the new page load sorts out the rest
    vi.advanceTimersByTime(15_000);
    expect(replace.mock.calls).toEqual([["/login"], ["/login"]]);
    expect(hidden()).toBe(true);
  });

  it("shows a page again that was only hidden for the back/forward cache", async () => {
    const { hidePage, showPage } = await import("./accountPage");
    hidePage();
    expect(hidden()).toBe(true);
    showPage();
    expect(root.style.visibility).toBe("");
    expect(root.style.opacity).toBe("");
  });
});
