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

import { linkTypeOf, withLinkType } from "@/lib/public/linkHtml";
describe("link types", () => {
  it("detects the kind of link", () => {
    expect(linkTypeOf("mailto:a@b.org")).toBe("mailto");
    expect(linkTypeOf("tel:+61")).toBe("tel");
    expect(linkTypeOf("/clubs/x")).toBe("site");
    expect(linkTypeOf("https://x.org")).toBe("https");
    expect(linkTypeOf("")).toBe("https");
  });
  it("switches kind while keeping what was typed", () => {
    expect(withLinkType("https://a@b.org", "mailto")).toBe("mailto:a@b.org");
    expect(withLinkType("mailto:+6171", "tel")).toBe("tel:+6171");
    expect(withLinkType("https://", "http")).toBe("http://");
    expect(withLinkType("https://clubs/x", "site")).toBe("/clubs/x");
  });
});
