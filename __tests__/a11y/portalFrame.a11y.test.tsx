import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { PortalFooterBar } from "@/components/website/associations/PortalFooter";
import ClubFooterBar from "@/components/layout/ClubFooterBar";
import PortalMenu from "@/components/website/associations/PortalMenu";
import PortalRightRail from "@/components/website/associations/PortalRightRail";
import NextGamesStrip from "@/components/website/home/NextGamesStrip";
import { LogoBadge } from "@/components/brand/LogoBadge";
import { portalMenu } from "@/lib/public/portalMenu";

/** Runs axe over rendered markup. Colour contrast needs a real browser, so it is left to the Playwright checks. */
async function violations(node: React.ReactElement): Promise<string[]> {
  document.body.innerHTML = `<main>${renderToStaticMarkup(node)}</main>`;
  const r = await axe.run(document.body, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } }, runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } });
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.html.slice(0, 90)).join(" | ")})`);
}

const club = { slug: "mud", name: "Mudgeeraba Hockey Club", shortName: "MUD" };
const assoc = { id: "gha", name: "Gold Coast Hockey Association", code: "GHA", href: "http://gha.localhost:3001/", logos: ["/icons/associations/gha.png"] };

describe("the checker itself", () => {
  it("catches an image with no alternative text and a link with no name", async () => {
    const found = await violations(createElement("div", null, createElement("img", { src: "/x.png" }), createElement("a", { href: "/y" })));
    expect(found.some((f) => f.startsWith("image-alt"))).toBe(true);
    expect(found.some((f) => f.startsWith("link-name"))).toBe(true);
  });
});

describe("portal frame accessibility", () => {
  const bar = (over: Partial<React.ComponentProps<typeof PortalFooterBar>> = {}) => <PortalFooterBar clubs={[club]} related={{ above: [assoc], alongside: [{ ...assoc, id: "rha", name: "Rockhampton Hockey Association" }] }} directoryHref="/associations/bha" partners={[{ name: "Acme", logoUrl: "/acme.png", url: "https://acme.example" }]} associationId="bha" name="Brisbane Hockey Association" {...over} />;
  it("the single footer bar", async () => { expect(await violations(bar())).toEqual([]); });
  it("footer with member associations and no clubs", async () => { expect(await violations(bar({ clubs: [], members: [assoc], related: { above: [], alongside: [] } }))).toEqual([]); });
  it("footer with nothing but links", async () => { expect(await violations(bar({ clubs: [], related: { above: [], alongside: [] }, partners: [] }))).toEqual([]); });
  it("a club whose logos all fail to load still has its name", async () => {
    document.body.innerHTML = `<main>${renderToStaticMarkup(<LogoBadge urls={[]} name="Mudgeeraba Hockey Club" initials="MUD" />)}</main>`;
    expect(document.body.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Mudgeeraba Hockey Club");
    expect(await violations(bar({ clubs: [{ ...club, logo: undefined }] }))).toEqual([]);
  });
  it("club footer line", async () => { expect(await violations(<ClubFooterBar />)).toEqual([]); });
  it("club footer line with governing body icons", async () => { expect(await violations(<ClubFooterBar governing={[assoc]} />)).toEqual([]); });
  it("footer shows icons only: the group names are for screen readers", async () => {
    const html = renderToStaticMarkup(bar());
    expect(html).not.toMatch(/>\s*(Clubs|Governing bodies|Member associations)\s*</);
    expect(html).toContain('aria-label="Governing bodies"');
    expect(html.match(/h-6 w-0\.5/g)?.length).toBe(3); // clubs | governing bodies | member associations | partners
  });
  it("menu", async () => { expect(await violations(<PortalMenu items={portalMenu("/associations/bha")} />)).toEqual([]); });
  it("right rail", async () => {
    expect(await violations(<PortalRightRail news={[{ id: "n1", title: "Season launch", date: "2026-03-01T00:00:00Z" }]} events={[{ id: "e1", title: "AGM", start: "2026-03-10T09:00:00Z" }]} nominations={[{ id: "w1", title: "State squad", closeDate: "2026-04-01", scopeName: "BHA" }]} ladders={[{ id: "sc1", label: "Premier League" }]} />)).toEqual([]);
  });
  it("next games strip", async () => {
    expect(await violations(<NextGamesStrip games={[{ matchId: "m1", division: "Premier League", dateTime: "2026-03-07T10:00:00Z", venue: "Perry Park", homeTeam: { name: "Alpha" }, awayTeam: { name: "Beta" } }]} divisions={["Premier League"]} allHref="/competitions/matches" />)).toEqual([]);
  });
});
