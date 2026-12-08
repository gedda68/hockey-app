import { describe, expect, it } from "vitest";
import { normalizeSiteConfig, resolveAssocNav, siteKind, ASSOC_MENU_KEYS } from "@/lib/public/clubSiteMenu";

describe("association site menu", () => {
  it("defaults to the association order and links", () => {
    const nav = resolveAssocNav({ menu: {} }, [], "bha");
    expect(nav.map((n) => n.label)).toEqual(["Home", "News", "Events", "Competitions", "Tournaments", "Clubs", "Contact", "Login"]);
    expect(nav[0].href).toBe("/associations/bha");
  });
  it("renames, hides, and puts added pages and links after Tournaments", () => {
    const config = normalizeSiteConfig({ menu: { clubs: { hidden: true }, news: { label: "Latest" }, home: { hidden: true } }, links: [{ id: "l1", label: "Rules", url: "https://example.com/rules", newTab: true }] }, "association");
    const nav = resolveAssocNav(config, [{ slug: "about", menuLabel: "About", order: 0 }], "bha");
    expect(nav.map((n) => n.label)).toEqual(["Home", "Latest", "Events", "Competitions", "Tournaments", "About", "Rules", "Contact", "Login"]);
    expect(nav.find((n) => n.label === "About")?.href).toBe("/associations/bha/p/about");
  });
  it("only keeps association menu keys and never hides Home or Login", () => {
    const c = normalizeSiteConfig({ menu: { shop: { label: "Shop" }, login: { hidden: true } } }, "association");
    expect(Object.keys(c.menu)).toEqual([]);
    expect(siteKind("association").keys).toEqual([...ASSOC_MENU_KEYS]);
    expect(siteKind("association").builtins).toEqual(["home"]);
  });
});
