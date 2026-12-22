import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme } from "./ThemeContext";

describe("applyTheme transition suppression and canonical meta colors", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.classList.remove("light", "dark", "theme-switching");
    document.documentElement.removeAttribute("data-theme");
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  });

  it("toggles theme-switching around root class/data-theme updates and syncs theme-color", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#010102";
    document.head.appendChild(meta);

    let rafCb: FrameRequestCallback | null = null;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCb = cb;
      return 1;
    });

    applyTheme("light");
    expect(document.documentElement.classList.contains("theme-switching")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(meta.getAttribute("content")).toBe("#f6f7f9");

    expect(rafCb).not.toBeNull();
    rafCb!(16);
    expect(document.documentElement.classList.contains("theme-switching")).toBe(false);

    applyTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(meta.getAttribute("content")).toBe("#010102");
  });
});
