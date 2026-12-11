import { describe, expect, it } from "vitest";
import { cleanGroup, cleanPlacement, morePagesOf, normalizeSiteConfig, resolveAssocNav, resolveNav, slugify, STANDARD_ABOUT_PAGES, type CustomPageLink } from "@/lib/public/clubSiteMenu";
import { groupMorePages } from "@/components/layout/MoreMenu";

const pages: CustomPageLink[] = [
  { slug: "board-members", menuLabel: "Board Members", order: 1, placement: "more", group: "About" },
  { slug: "life-members", menuLabel: "Life Members", order: 3, placement: "more", group: "About" },
  { slug: "judiciary", menuLabel: "Judiciary", order: 2, placement: "more", group: "About" },
  { slug: "sponsors", menuLabel: "Sponsors", order: 0 },
  { slug: "rules", menuLabel: "Rules", order: 1, placement: "more", group: "Play" },
];

describe("hamburger menu pages", () => {
  it("keeps hamburger pages out of the site menu, for associations and clubs", () => {
    const a = resolveAssocNav(normalizeSiteConfig({}, "association"), pages, "bha").map((i) => i.label);
    expect(a).toContain("Sponsors");
    expect(a).not.toContain("Board Members");
    const c = resolveNav(normalizeSiteConfig({}), pages, "club", "c1").map((i) => i.label);
    expect(c).toContain("Sponsors");
    expect(c).not.toContain("Judiciary");
  });
  it("lists them by group then order, with links to the association's page", () => {
    const more = morePagesOf(pages, "bha");
    expect(more.map((m) => m.label)).toEqual(["Board Members", "Judiciary", "Life Members", "Rules"]);
    expect(more[0].href).toBe("/associations/bha/p/board-members");
    expect(groupMorePages(more).map((g) => [g.group, g.pages.length])).toEqual([["About", 3], ["Play", 1]]);
  });
  it("cleans the placement and group", () => {
    expect(cleanPlacement("more")).toBe("more");
    expect(cleanPlacement("junk")).toBe("menu");
    expect(cleanGroup("  About   us ")).toBe("About us");
    expect(cleanGroup(5)).toBe("");
  });
  it("the standard About pages each make a usable address", () => {
    expect(STANDARD_ABOUT_PAGES).toHaveLength(6);
    expect(STANDARD_ABOUT_PAGES.map(slugify)).toContain("safeguarding-integrity");
  });
});
