/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import postcss, { type AtRule, type Root, type Rule } from "postcss";
import tailwindcss from "tailwindcss";
import { beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error a plain CommonJS file without types
import config from "../../tailwind.config.cjs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Command, CommandList } from "@/components/ui/command";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import EditReviewDialog from "@/components/reviews/EditReviewDialog";
import LogReviewDialog from "@/components/reviews/LogReviewDialog";
import AuthShell from "@/pages/auth/AuthShell";
import Demo from "@/pages/Demo";
import Landing from "@/pages/Landing";
import { renderWithProviders } from "./utils";

/*
 * Compiles the real stylesheet for the classes a component really has, so these fail when
 * the rule, the Tailwind configuration or the class goes missing.
 */
const source = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
const compile = async (classes: string): Promise<Root> => {
  const plugin = tailwindcss({ ...config, content: [{ raw: classes, extension: "html" }] });
  return (await postcss([plugin]).process(source, { from: undefined })).root as Root;
};

const mediaOf = (rule: Rule) =>
  rule.parent?.type === "atrule" ? (rule.parent as AtRule).params : "screen and paper";

/** Every value of a property set by rules whose selector matches, with its media query. */
function values(root: Root, selector: RegExp, prop: string) {
  const found: { media: string; value: string }[] = [];
  root.walkRules(selector, (rule) =>
    rule.walkDecls(prop, (d) => {
      found.push({ media: mediaOf(rule), value: d.value });
    }),
  );
  return found;
}

const TOUCH = "(max-width: 1023px), (pointer: coarse)";
const PX_44 = "2.75rem";

describe("44px targets on phones, tablets and touch screens", () => {
  it.each(["default", "sm", "lg", "icon"] as const)("button size %s", async (size) => {
    render(<Button size={size}>x</Button>);
    const css = await compile(screen.getByRole("button").className);
    expect(values(css, /touch/, "min-height")).toEqual([{ media: TOUCH, value: PX_44 }]);
    expect(values(css, /touch/, "min-width")).toEqual([{ media: TOUCH, value: PX_44 }]);
  });

  it("text fields and selects", async () => {
    render(<Input aria-label="x" />);
    const css = await compile(`${screen.getByLabelText("x").className} obsidian-select`);
    expect(values(css, /touch/, "height")).toEqual([{ media: TOUCH, value: PX_44 }]);
    expect(values(css, /obsidian-select$/, "min-height")).toEqual([
      { media: TOUCH, value: "var(--k-touch-min)" },
    ]);
    expect(values(css, /^:root/, "--k-touch-min")[0]!.value).toBe("44px");
  });
});

describe("a number field", () => {
  // The browser steps a focused one by wheel only while its arrows are part of the layout.
  it("has no arrows, so the wheel scrolls the form and leaves the number alone", async () => {
    const css = await compile("");
    const arrows = /^input\[type="number"\]::-webkit-inner-spin-button$/;
    expect(values(css, arrows, "display")).toEqual([{ media: "screen and paper", value: "none" }]);
  });
});

describe("the brand link on public pages", () => {
  it.each([
    ["landing page", <Landing key="l" />],
    ["demo", <Demo key="d" />],
    ["sign-in and other forms", <AuthShell key="a" title="x" children={null} />],
  ])("is a 44px target on touch screens: %s", async (_name, page) => {
    renderWithProviders(page);
    const link = (await screen.findAllByRole("link")).find((l) => l.getAttribute("href") === "/")!;
    const css = await compile(link.className);
    expect(values(css, /touch/, "min-height")).toEqual([{ media: TOUCH, value: PX_44 }]);
  });
});

describe("paper", () => {
  let css: Root;
  beforeAll(async () => {
    css = await compile("dark:text-white");
  });
  const display = (selector: string) => {
    let hidden = false;
    css.walkAtRules("media", (media) => {
      if (media.params !== "print") return;
      media.walkRules((rule) => {
        if (rule.selectors.includes(selector))
          rule.walkDecls("display", (d) => {
            hidden = d.value === "none" && !!d.important;
          });
      });
    });
    return hidden ? "none" : "shown";
  };

  it("never gets dark colours", () => {
    expect(values(css, /dark\\:text-white/, "color").map((v) => v.media)).toEqual(["not print"]);
    const danger = values(css, /\.dark/, "--k-danger-bg-rgb");
    expect(danger).toEqual([{ media: "not print", value: "36 18 21" }]);
  });

  it.each(["#floating-player", "#app-sidebar", "[data-sonner-toaster]", "main select"])(
    "leaves out %s",
    (selector) => expect(display(selector)).toBe("none"),
  );

  it("leaves out buttons but keeps section headings, which are buttons too", () => {
    expect(display("main button:not(:is(h2, h3) > button)")).toBe("none");
    document.body.innerHTML = "<main><h2><button>DAM</button></h2><button>Edit</button></main>";
    const gone = document.querySelectorAll("main button:not(h2 > button):not(h3 > button)");
    expect([...gone].map((b) => b.textContent)).toEqual(["Edit"]);
  });
});

describe("the page behind an open dialog", () => {
  it("cannot scroll, and does not move when its scrollbar goes away", async () => {
    const css = await compile("");
    expect(values(css, /^body\[data-scroll-locked\]$/, "overflow")[0]?.value).toBe("hidden");
    expect(values(css, /has\(body\[data-scroll-locked\]\)/, "scrollbar-gutter")[0]?.value).toBe(
      "stable",
    );
  });
});

/*
 * On screens below 150% scaling Chromium gives a scrolling area a layer of its own only if it
 * has an opaque background; without one, every step of the wheel redraws it.
 */
describe("areas that scroll inside a dialog have an opaque background, the one around them", () => {
  const backgrounds = async (el: Element) =>
    values(await compile(el.className), /^\.bg-/, "background-color").map((v) => v.value);
  const take = {
    id: "r1",
    date: "2026-12-01",
    score: 90,
    machineType: "DAM" as const,
    keyChange: 0,
    variant: null,
    issues: [],
    notes: null,
    details: null,
  };

  it.each([
    ["Log a take", <LogReviewDialog key="l" open onOpenChange={() => undefined} />],
    [
      "Edit take",
      <EditReviewDialog key="e" review={take as never} song={null} onClose={() => undefined} />,
    ],
  ])("%s", async (_name, dialog) => {
    renderWithProviders(dialog);
    const around = await screen.findByRole("dialog");
    const area = around.querySelector("form > .overflow-y-auto")!;
    expect(await backgrounds(area)).toEqual(["hsl(var(--card))"]);
    expect(await backgrounds(area)).toEqual(await backgrounds(around));
  });

  it("lists to choose from", async () => {
    render(
      <Command>
        <CommandList />
      </Command>,
    );
    const list = document.querySelector("[cmdk-list]")!;
    expect(await backgrounds(list)).toEqual(["hsl(var(--popover))"]);
    expect(await backgrounds(list)).toEqual(await backgrounds(list.closest("[cmdk-root]")!));
  });
});

describe("the page behind an open dialog is darkened, not blurred", () => {
  // Without graphics acceleration a blur is computed again on every frame of scrolling.
  const noop = () => undefined;
  it.each([
    ["dialog", "dialog", <LogReviewDialog key="l" open onOpenChange={noop} />],
    [
      "question",
      "alertdialog",
      <ConfirmDialog
        key="c"
        open
        onOpenChange={noop}
        title="Delete?"
        description="x"
        confirmLabel="Delete"
        onConfirm={noop}
      />,
    ],
  ])("%s", async (_name, role, ui) => {
    renderWithProviders(ui);
    await screen.findByRole(role);
    const layer = document.querySelector('[class*="--k-scrim"]')!;
    const css = await compile(layer.className);
    expect(values(css, /^\.bg-/, "background-color").map((v) => v.value)).toEqual([
      "var(--k-scrim)",
    ]);
    expect(values(css, /./, "backdrop-filter")).toEqual([]);
  });
});
