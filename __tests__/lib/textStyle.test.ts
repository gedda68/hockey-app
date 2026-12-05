import { describe, expect, it } from "vitest";
import { FONT_FAMILIES, pillHtml, readableOn, styledSpan } from "@/lib/public/textStyle";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("text style", () => {
  it("wraps text with only allow-listed font, size and colour", () => {
    const f = FONT_FAMILIES[4].value;
    const out = styledSpan("hi", { fontFamily: f, fontSize: 24, color: "#DC2626" });
    expect(out).toContain("font-size:24px");
    expect(out).toContain("color:#dc2626");
    expect(out).toContain("font-family:Georgia");
    expect(styledSpan("hi", { fontFamily: "evil;x", fontSize: 13, color: "red" })).toBe("hi");
  });
  it("builds pills and picks readable text", () => {
    expect(pillHtml("New", "#16a34a", "#ffffff")).toContain("border-radius:9999px");
    expect(pillHtml("", "#16a34a", "#fff")).toBeNull();
    expect(readableOn("#ffffff")).toBe("#0f172a");
    expect(readableOn("#0f172a")).toBe("#ffffff");
  });
  it("sanitiser keeps fonts, pills and cell colours and drops anything else", () => {
    const pill = sanitizeSiteHtml(pillHtml("New", "#16a34a", "#ffffff")!);
    expect(pill).toContain("border-radius:9999px");
    expect(pill).toContain("background-color:#16a34a");
    expect(pill).toContain("padding:2px 12px");
    expect(sanitizeSiteHtml(styledSpan("x", { fontFamily: FONT_FAMILIES[3].value, fontSize: 18 }))).toContain("font-family:");
    expect(sanitizeSiteHtml('<table><tbody><tr><td style="background-color:#fee2e2;color:#dc2626">x</td></tr></tbody></table>')).toContain("background-color:#fee2e2");
    expect(sanitizeSiteHtml('<span style="font-family:url(http://x/a);position:fixed;display:block">x</span>')).not.toMatch(/url|position|display/);
  });
});
