import { describe, expect, it } from "vitest";
import { EDITABLE_BUILTIN_PAGES, cleanLinkUrl, cleanLinks, normalizeSiteConfig, resolveNav } from "@/lib/public/clubSiteMenu";

describe("menu links", () => {
  it("accepts safe addresses only", () => {
    expect(cleanLinkUrl("/clubs/chc/p/history")).toBe("/clubs/chc/p/history");
    expect(cleanLinkUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(cleanLinkUrl("mailto:club@example.com")).toBe("mailto:club@example.com");
    expect(cleanLinkUrl("tel:+61 7 3000 0000")).toBe("tel:+61 7 3000 0000");
    expect(cleanLinkUrl("example.com")).toBe("https://example.com");
    expect(cleanLinkUrl("http://example.com")).toBe("https://example.com");
    expect(cleanLinkUrl("javascript:alert(1)")).toBe("");
    expect(cleanLinkUrl("//evil.example")).toBe("");
    expect(cleanLinkUrl("")).toBe("");
  });
  it("drops incomplete links, keeps ids, caps the count", () => {
    const out = cleanLinks([{ id: "a", label: "Fees", url: "https://x.com" }, { label: "", url: "https://y.com" }, { label: "No url", url: "" }, { label: "Mail", url: "mailto:a@b.co", newTab: false }]);
    expect(out.map((l) => l.label)).toEqual(["Fees", "Mail"]);
    expect(out[0].id).toBe("a");
    expect(out[0].newTab).toBe(true);
    expect(out[1].newTab).toBe(false);
    expect(cleanLinks(Array.from({ length: 20 }, (_, i) => ({ label: `L${i}`, url: "/x" })))).toHaveLength(8);
  });
  it("shows links after custom pages, after Shop", () => {
    const cfg = normalizeSiteConfig({ links: [{ label: "Sponsors", url: "https://s.com" }] });
    const nav = resolveNav(cfg, [{ slug: "history", menuLabel: "History", order: 0 }], "chc", "c1");
    const keys = nav.map((n) => n.key);
    expect(keys.slice(keys.indexOf("shop"), keys.indexOf("shop") + 3)).toEqual(["shop", "custom", "link"]);
    expect(nav.find((n) => n.key === "link")).toMatchObject({ label: "Sponsors", href: "https://s.com", newTab: true });
  });
  it("every menu page can have its own content", () => {
    for (const k of ["news", "fixtures", "events", "join", "contact"]) expect(EDITABLE_BUILTIN_PAGES).toContain(k);
  });
});
