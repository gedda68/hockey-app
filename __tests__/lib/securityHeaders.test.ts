import { describe, expect, it } from "vitest";
import { CSP_REPORT_ONLY, securityHeaders } from "@/lib/security/headers";

const get = (h: { key: string; value: string }[], k: string) => h.find((x) => x.key === k)?.value;

describe("security headers", () => {
  it("always sends the basic protections", () => {
    const h = securityHeaders({ production: false });
    expect(get(h, "X-Content-Type-Options")).toBe("nosniff");
    expect(get(h, "X-Frame-Options")).toBe("SAMEORIGIN");
    expect(get(h, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get(h, "Permissions-Policy")).toContain("camera=()");
  });
  it("pins HTTPS only in production", () => {
    expect(get(securityHeaders({ production: false }), "Strict-Transport-Security")).toBeUndefined();
    expect(get(securityHeaders({ production: true }), "Strict-Transport-Security")).toContain("max-age=31536000");
  });
  it("keeps the content policy report-only, so it cannot break a page", () => {
    const h = securityHeaders({ production: true });
    expect(get(h, "Content-Security-Policy")).toBeUndefined();
    expect(get(h, "Content-Security-Policy-Report-Only")).toBe(CSP_REPORT_ONLY);
    expect(CSP_REPORT_ONLY).toContain("object-src 'none'");
    expect(CSP_REPORT_ONLY).toContain("frame-ancestors 'self'");
  });
});
