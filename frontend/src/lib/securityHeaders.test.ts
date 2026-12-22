// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("nginx security headers CSP", () => {
  it("splits style-src-elem 'self' and style-src-attr 'unsafe-inline'", () => {
    const conf = readFileSync(resolve(process.cwd(), "nginx/security-headers.conf"), "utf8");
    expect(conf).toContain("style-src-elem 'self'");
    expect(conf).toContain("style-src-attr 'unsafe-inline'");
    expect(conf).not.toContain("style-src 'self' 'unsafe-inline'");
  });
});
