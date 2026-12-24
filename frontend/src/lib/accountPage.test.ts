import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const root = document.documentElement;
const replace = vi.fn();
const reload = vi.fn();
const hidden = () => root.style.visibility === "hidden" && root.style.opacity === "0";

describe("leaving a page of the previous account", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    replace.mockClear();
    reload.mockClear();
    vi.stubGlobal("location", { pathname: "/songs", search: "?q=1", replace, reload });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    root.removeAttribute("style");
    document.body.innerHTML = "";
  });

  it("hides the page at once and keeps it hidden until the new one is there", async () => {
    const { leavePage, showPage } = await import("./accountPage");
    leavePage("/login");
    expect(replace).toHaveBeenCalledWith("/login");
    expect(hidden()).toBe(true);
    showPage(); // e.g. pageshow of a page restored by Back
    expect(hidden()).toBe(true);
  });

  describe("when the new page does not come (Stop, or a server that hangs)", () => {
    const text = () => document.body.textContent;
    const setup = async () => {
      const page = await import("./accountPage");
      await (await import("@/i18n")).default.loadNamespaces(["common"]);
      document.body.innerHTML =
        '<div id="root">田中太郎 57 takes<img src="photo.jpg" alt=""></div><div role="dialog">notes</div>';
      return page;
    };

    it.each([
      ["/login", "You are logged out.", "Go to sign-in"],
      ["/dashboard", "This page has to be loaded again.", "Load page"],
    ])("shows a link to %s within a second and nothing else", async (path, message, label) => {
      const { leavePage, onLeavePage } = await setup();
      const clear = vi.fn();
      onLeavePage(clear);
      leavePage(path);
      vi.advanceTimersByTime(600);
      expect(hidden()).toBe(true); // usually the new page is there by now
      vi.advanceTimersByTime(300);
      expect(clear).toHaveBeenCalledTimes(1);
      expect(text()).toBe(message + label);
      expect(document.images).toHaveLength(0);
      expect(document.body.children).toHaveLength(1);
      expect(hidden()).toBe(false);
      const link = document.querySelector("a")!;
      expect(link.getAttribute("href")).toBe(path);
      expect(link).toHaveFocus();
    });

    it("leaves the next step to the user", async () => {
      const { leavePage } = await setup();
      leavePage("/login");
      vi.advanceTimersByTime(600_000);
      expect(replace).toHaveBeenCalledTimes(1);
    });

    it("is loaded again when Back returns to it: by then it may be wrong", async () => {
      const { leavePage } = await setup();
      leavePage("/login");
      vi.advanceTimersByTime(1_000);
      const restored = new Event("pageshow");
      Object.defineProperty(restored, "persisted", { value: true });
      window.dispatchEvent(restored);
      expect(reload).toHaveBeenCalled();
    });

    it("goes on when somebody signs in again in another tab, not when storage is cleared", async () => {
      const { leavePage } = await setup();
      leavePage("/login");
      vi.advanceTimersByTime(1_000);
      const marker = (value: string | null, key: string | null = "myuta-account") => {
        if (value === null) localStorage.removeItem("myuta-account");
        else localStorage.setItem("myuta-account", value);
        window.dispatchEvent(new StorageEvent("storage", { key }));
      };
      replace.mockClear();
      marker(""); // another tab was told about the same sign-out
      marker(null, null);
      expect(replace).not.toHaveBeenCalled();
      marker("u2");
      expect(replace).toHaveBeenCalledWith("/login");
      localStorage.clear();
    });

    it("removes the old page even if taking the app down fails", async () => {
      const { leavePage, onLeavePage } = await setup();
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
      onLeavePage(() => {
        throw new Error("unmount");
      });
      leavePage("/login");
      vi.advanceTimersByTime(1_000);
      expect(text()).not.toContain("田中太郎");
      expect(text()).toContain("You are logged out.");
      expect(error).toHaveBeenCalled();
      error.mockRestore();
    });
  });

  it("goes to one place only: the first reason wins", async () => {
    const { leavePage } = await import("./accountPage");
    leavePage("/login");
    leavePage("/dashboard");
    expect(replace.mock.calls).toEqual([["/login"]]);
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
