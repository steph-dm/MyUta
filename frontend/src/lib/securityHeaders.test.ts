import conf from "../../nginx/security-headers.conf?raw";
import { describe, expect, it } from "vitest";

describe("nginx security headers CSP", () => {
  it("splits style-src-elem 'self' and style-src-attr 'unsafe-inline'", () => {
    expect(conf).toContain("style-src-elem 'self'");
    expect(conf).toContain("style-src-attr 'unsafe-inline'");
    expect(conf).not.toContain("style-src 'self' 'unsafe-inline'");
  });
});
