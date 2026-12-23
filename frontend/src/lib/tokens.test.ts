// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = (rel: string) => readFileSync(resolve(process.cwd(), "src", rel), "utf8");

describe("Linear Obsidian canonical token parity", () => {
  it("matches portfolio-shared tokens.json values and drops legacy aliases", () => {
    const indexCss = src("index.css");
    expect(indexCss).toContain("--k-rail-bg: #070809;");
    expect(indexCss).toContain("--k-border-control: #656a78;");
    expect(indexCss).toContain("--k-border-control: #7c8498;");
    expect(indexCss).toContain("--k-beam-center: rgba(130, 143, 255, 0.45);");
    expect(indexCss).toContain("--k-beam-center: rgba(76, 88, 191, 0.45);");
    expect(indexCss).toContain("--k-known: #27a644;");
    expect(indexCss).toContain("--k-known-text: #4cc38a;");
    expect(indexCss).toContain("--k-danger: #e55353;");
    expect(indexCss).toContain("--k-danger-light: #f27474;");
    expect(indexCss).toContain("--k-danger-bg: #241215;");
    expect(indexCss).toContain("--k-danger: #b82935;");
    expect(indexCss).toContain("--k-control: #eceef2;");
    expect(indexCss).toContain("--k-scrim: rgba(10, 12, 18, 0.48);");
    expect(indexCss).toContain("--k-scrim: rgba(1, 1, 2, 0.72);");
    expect(indexCss).toContain(".k-beam");
    expect(indexCss).toContain("html.theme-switching *");
    expect(indexCss).toContain("@media print");
    expect(indexCss).not.toContain("--k-rail:");
    expect(indexCss).not.toContain(".obsidian-beam");
  });

  it("uses light-safe --k-scrim, 90dvh scroll clamping, even 12px gutters, and >=44px touch targets", () => {
    for (const rel of ["components/ui/dialog.tsx", "components/ui/alert-dialog.tsx"]) {
      const code = src(rel);
      expect(code).toContain("bg-[var(--k-scrim)]");
      expect(code).toContain("max-h-[90dvh]");
      expect(code).toContain("overflow-y-auto");
      // 12px each side comes from the width; a margin would shift the centred dialog sideways
      expect(code).toContain("left-[50%] top-[50%] z-50 grid w-[calc(100%-1.5rem)]");
      expect(code).not.toMatch(/\bm[xlr]-\d/);
      expect(code).not.toContain("bg-[#010102]/80");
    }
    expect(src("components/ui/dialog.tsx")).toContain("h-11 w-11");
    expect(src("components/layout/AppLayout.tsx")).toContain("bg-[var(--k-scrim)]");
    expect(src("components/layout/AppLayout.tsx")).not.toContain("bg-[#010102]/75");
    expect(src("components/player/FloatingPlayer.tsx")).toContain("h-11 w-11");
    expect(src("components/reviews/ReviewsTable.tsx")).toContain("h-11 w-11");
    expect(src("components/profile/FavoritesCard.tsx")).not.toContain("h-6 w-6");
  });
});
