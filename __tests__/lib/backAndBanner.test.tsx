import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import BackLink from "@/components/ui/BackLink";
import PageBanner from "@/components/clubs/PageBanner";

describe("BackLink", () => {
  it("is a small pill link with an arrow", () => {
    const html = renderToStaticMarkup(<BackLink href="/news">All news</BackLink>);
    expect(html).toContain('href="/news"');
    expect(html).toContain("rounded-full");
    expect(html).toContain("<svg");
    expect(html).toContain("All news");
  });
  it("is a button when given a click handler, and has a light-on-dark tone", () => {
    expect(renderToStaticMarkup(<BackLink onClick={() => undefined}>Back</BackLink>)).toContain("<button");
    expect(renderToStaticMarkup(<BackLink href="/" tone="onDark">Home</BackLink>)).toContain("text-white");
  });
});

describe("PageBanner", () => {
  it("shows the standard banner heading with the club colours from the page frame", () => {
    const html = renderToStaticMarkup(<PageBanner title="Events" subtitle="Upcoming events" />);
    expect(html).toContain("<h1");
    expect(html).toContain("Events");
    expect(html).toContain("var(--banner-from");
    expect(html).toContain("Upcoming events");
  });
});

describe("PageBanner back button", () => {
  it("puts the Back button inside the banner", () => {
    const html = renderToStaticMarkup(<PageBanner title="News" back={{ href: "/", label: "Home" }} />);
    expect(html).toContain('href="/"');
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf('href="/"'));
    expect(html.indexOf('href="/"')).toBeLessThan(html.indexOf("</header>"));
    expect(html).toContain("Home");
  });
});

import MainOnly from "@/components/clubs/MainOnly";
import { ActivePageContext } from "@/components/clubs/activePage";
describe("MainOnly", () => {
  it("shows live content only under the main button", () => {
    const show = (v: string | null) => renderToStaticMarkup(<ActivePageContext.Provider value={v}><MainOnly><b>live</b></MainOnly></ActivePageContext.Provider>);
    expect(show("main")).toContain("live");
    expect(show(null)).toContain("live");
    expect(show("sec-1")).not.toContain("live");
  });
});

describe("PageBanner extras", () => {
  it("can sit flat on top of a card, carry badges and a photo", () => {
    const html = renderToStaticMarkup(<PageBanner flat badges={<span>LIVE</span>} imageUrl="https://x.test/a.jpg" title="Event" />);
    expect(html).toContain("LIVE");
    expect(html).toContain("url(");
    expect(html).not.toContain("rounded-3xl");
  });
});
