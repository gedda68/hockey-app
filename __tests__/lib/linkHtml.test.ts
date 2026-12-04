import { describe, expect, it } from "vitest";
import { cleanLinkUrl, linkHtml } from "@/lib/public/linkHtml";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("link dialog html", () => {
  it("uses the display text and opens in a new page when asked", () => {
    expect(linkHtml({ text: "Join us", url: "https://x.org/join", newPage: true })).toBe('<a href="https://x.org/join" target="_blank" rel="noopener noreferrer">Join us</a>');
    expect(linkHtml({ text: "Join us", url: "https://x.org/join", newPage: false })).toBe('<a href="https://x.org/join">Join us</a>');
  });
  it("falls back to the address as text and escapes markup", () => {
    expect(linkHtml({ text: "", url: "mailto:a@b.org", newPage: false })).toContain(">a@b.org</a>");
    expect(linkHtml({ text: "<b>x</b>", url: "https://x.org", newPage: false })).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
  it("rejects unsafe or malformed addresses", () => {
    expect(cleanLinkUrl("javascript:alert(1)")).toBeNull();
    expect(cleanLinkUrl("https://a b")).toBeNull();
    expect(linkHtml({ text: "x", url: "data:text/html,x", newPage: false })).toBeNull();
  });
  it("survives the server sanitiser with rel kept", () => {
    const out = sanitizeSiteHtml(linkHtml({ text: "Join", url: "https://x.org", newPage: true })!);
    expect(out).toContain('target="_blank"');
    expect(out).toContain("noopener");
  });
});
