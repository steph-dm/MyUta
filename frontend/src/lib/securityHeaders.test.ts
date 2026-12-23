import conf from "../../nginx/security-headers.conf?raw";
import entry from "../index.tsx?raw";
import { describe, expect, it } from "vitest";

describe("nginx security headers CSP", () => {
  it("splits style-src-elem 'self' and style-src-attr 'unsafe-inline'", () => {
    expect(conf).toContain("style-src-elem 'self'");
    expect(conf).toContain("style-src-attr 'unsafe-inline'");
    expect(conf).not.toContain("style-src 'self' 'unsafe-inline'");
  });

  it("bundles the toast styles, because the CSP blocks the <style> tag Sonner injects", () => {
    expect(entry).toContain('import "sonner/dist/styles.css"');
  });
});
