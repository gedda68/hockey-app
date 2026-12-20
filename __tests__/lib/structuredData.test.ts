import { describe, it, expect } from "vitest";
import { breadcrumbLd, jsonLdString, newsArticleLd, organizationLd, sportsEventLd } from "@/lib/seo/structuredData";
import { NO_INDEX, pageMeta } from "@/lib/seo/pageMeta";

describe("structured data", () => {
  it("cannot close the script tag early", () => {
    const s = jsonLdString({ name: "</script><script>alert(1)</script> & co" });
    expect(s).not.toContain("<");
    expect(s).not.toContain(">");
    expect(JSON.parse(s).name).toContain("</script>");
  });
  it("describes a match, and skips one with no usable date", () => {
    const e = sportsEventLd({ name: "Rams v Hawks", startDate: "2026-05-02T08:00:00.000Z", url: "https://x.test/competitions/matches/1", homeTeam: "Rams", awayTeam: "Hawks", venueName: "State Hockey Centre", status: "postponed" });
    expect(e?.["@type"]).toBe("SportsEvent");
    expect(e?.eventStatus).toBe("https://schema.org/EventPostponed");
    expect((e?.location as { name: string }).name).toBe("State Hockey Centre");
    expect(sportsEventLd({ name: "x", startDate: "soon", url: "u", homeTeam: "a", awayTeam: "b" })).toBeNull();
  });
  it("leaves out empty fields", () => {
    expect(organizationLd({ name: "Rams", url: "https://x.test", kind: "club" })).not.toHaveProperty("logo");
    expect(organizationLd({ name: "BHA", url: "https://x.test", kind: "association" })["@type"]).toBe("SportsOrganization");
    const a = newsArticleLd({ headline: "H".repeat(200), url: "u", publisher: "BHA", datePublished: "not a date" });
    expect((a.headline as string).length).toBe(110);
    expect(a).not.toHaveProperty("datePublished");
  });
  it("numbers breadcrumbs from 1", () => {
    const b = breadcrumbLd([{ name: "Home", url: "a" }, { name: "News", url: "b" }]);
    expect((b.itemListElement as { position: number }[]).map((i) => i.position)).toEqual([1, 2]);
  });
  it("builds page metadata and a no-index marker", () => {
    expect(pageMeta("About", "d", "/about").alternates?.canonical).toBe("/about");
    expect(NO_INDEX.robots).toEqual({ index: false, follow: false });
  });
});
