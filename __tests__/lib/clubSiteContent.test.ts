import { describe, expect, it } from "vitest";
import { normalizeSiteConfig, resolveNav, slugify, cleanLabel, MENU_KEYS } from "@/lib/public/clubSiteMenu";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("resolveNav", () => {
  it("defaults to the standard order", () => {
    const labels = resolveNav({ menu: {} }, [], "chc", "c1").map((n) => n.label);
    expect(labels).toEqual(["Home", "News", "Mens", "Womens", "Fixtures", "Events", "Info", "Shop", "Join", "Contact", "Club login"]);
  });
  it("renames, hides, and puts custom pages after Shop", () => {
    const nav = resolveNav(
      { menu: { info: { label: "About us" }, womens: { hidden: true }, home: { hidden: true } as never, login: { label: "Members" } } },
      [{ slug: "honour-board", menuLabel: "Honour board", order: 1 }, { slug: "policies", menuLabel: "Policies", order: 0 }],
      "chc", "c1",
    );
    expect(nav.map((n) => n.label)).toEqual(["Home", "News", "Mens", "Fixtures", "Events", "About us", "Shop", "Policies", "Honour board", "Join", "Contact", "Members"]);
    expect(nav.find((n) => n.label === "Policies")?.href).toBe("/clubs/chc/p/policies");
  });
});

describe("normalizeSiteConfig", () => {
  it("never allows hiding Home or Club login, trims names and rejects odd image URLs", () => {
    const c = normalizeSiteConfig({ headerImageUrl: "javascript:alert(1)", menu: { home: { hidden: true }, login: { hidden: true, label: "  Sign   in  " }, shop: { hidden: true }, bogus: { label: "x" } } });
    expect(c.headerImageUrl).toBeUndefined();
    expect(c.menu.home).toBeUndefined();
    expect(c.menu.login).toEqual({ label: "Sign in" });
    expect(c.menu.shop).toEqual({ hidden: true });
    expect(Object.keys(c.menu).every((k) => (MENU_KEYS as readonly string[]).includes(k))).toBe(true);
    expect(normalizeSiteConfig({ headerImageUrl: "/icons/clubs/x/site/a.png" }).headerImageUrl).toBe("/icons/clubs/x/site/a.png");
  });
  it("limits menu names", () => {
    expect(cleanLabel("x".repeat(80)).length).toBe(24);
    expect(slugify("Honour Board & History!")).toBe("honour-board-history");
  });
});

describe("sanitizeSiteHtml", () => {
  it("keeps formatting, images, tables and document links", () => {
    const html = '<h2>Hi</h2><p style="text-align:center;color:#ff0000"><strong>Bold</strong></p><img src="/icons/clubs/x/site/a.png" alt="a"><a href="/uploads/events/documents/1.pdf" target="_blank">Doc</a><table><tbody><tr><td>1</td></tr></tbody></table>';
    const out = sanitizeSiteHtml(html);
    expect(out).toContain("<h2>Hi</h2>");
    expect(out).toContain("text-align:center");
    expect(out).toContain("<img");
    expect(out).toContain('href="/uploads/events/documents/1.pdf"');
    expect(out).toContain("<table>");
    expect(out).toContain('rel="noopener noreferrer"');
  });
  it("strips scripts, handlers, iframes, javascript links and unsafe styles", () => {
    const out = sanitizeSiteHtml('<script>alert(1)</script><p onclick="x()" style="position:fixed;color:red">a</p><iframe src="https://e.com"></iframe><a href="javascript:alert(1)">b</a><img src="http://insecure/x.png" onerror="x()">');
    expect(out).not.toMatch(/script|onclick|onerror|iframe|javascript:|position|http:\/\//i);
  });
});
