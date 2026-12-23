/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ThemeSelector from "@/components/shared/ThemeSelector";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { applyTheme, ThemeProvider } from "./ThemeContext";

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

describe("the theme somebody chose, or the system's", () => {
  const root = document.documentElement;
  let systemDark = false;
  let listeners: (() => void)[] = [];
  const setSystem = (dark: boolean) =>
    act(() => {
      systemDark = dark;
      listeners.forEach((l) => l());
    });
  /** What public/theme-init.js does before the app starts. */
  const themeInit = () =>
    new Function(readFileSync(resolve(process.cwd(), "public/theme-init.js"), "utf8"))();
  const start = () => {
    root.classList.remove("light", "dark");
    themeInit();
    return render(
      <ThemeProvider>
        <ThemeSelector />
        <ThemeToggle />
      </ThemeProvider>,
    );
  };
  const shown = () => (root.classList.contains("dark") ? "dark" : "light");
  const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));

  beforeEach(() => {
    localStorage.clear();
    systemDark = false;
    listeners = [];
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          get matches() {
            return query.includes("dark") && systemDark;
          },
          addEventListener: (_: string, l: () => void) => listeners.push(l),
          removeEventListener: (_: string, l: () => void) => {
            listeners = listeners.filter((x) => x !== l);
          },
        }) as unknown as MediaQueryList,
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    root.classList.remove("light", "dark", "theme-switching");
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  });

  it("follows the system live and stores nothing until somebody chooses", () => {
    start();
    expect(shown()).toBe("light");
    setSystem(true);
    expect(shown()).toBe("dark");
    expect(screen.getByRole("switch")).toBeChecked();
    setSystem(false);
    expect(shown()).toBe("light");
    expect(localStorage.getItem("theme")).toBeNull();
    expect(screen.getByRole("radio", { name: "System" })).toBeChecked();
  });

  it.each(["light", "dark"])("keeps a stored %s, whatever the system says", (stored) => {
    localStorage.setItem("theme", stored);
    systemDark = stored === "light";
    start();
    expect(shown()).toBe(stored);
    setSystem(!systemDark);
    expect(shown()).toBe(stored);
    expect(localStorage.getItem("theme")).toBe(stored);
  });

  it("stores a choice, and follows again after System", () => {
    start();
    choose("Dark");
    expect(shown()).toBe("dark");
    expect(localStorage.getItem("theme")).toBe("dark");
    choose("System");
    expect(shown()).toBe("light");
    expect(localStorage.getItem("theme")).toBeNull();
    setSystem(true);
    expect(shown()).toBe("dark");
  });

  it("takes the quick switch as a choice", () => {
    systemDark = true;
    start();
    fireEvent.click(screen.getByRole("switch"));
    expect(shown()).toBe("light");
    expect(localStorage.getItem("theme")).toBe("light");
    expect(screen.getByRole("radio", { name: "Light" })).toBeChecked();
  });

  it("never disagrees with theme-init.js on the next visit", () => {
    for (const choice of ["System", "Light", "Dark"])
      for (const dark of [false, true]) {
        localStorage.clear();
        systemDark = dark;
        const view = start();
        choose(choice);
        const before = shown();
        view.unmount();
        root.classList.remove("light", "dark");
        themeInit();
        expect(`${choice} ${dark} ${shown()}`).toBe(`${choice} ${dark} ${before}`);
      }
  });
});
