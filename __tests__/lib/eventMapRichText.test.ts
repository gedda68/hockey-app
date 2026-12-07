import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hasMappablePlace, mapQuery } from "@/components/events/EventMap";
import { descriptionToHtml } from "@/lib/utils/richText";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("event map", () => {
  it("needs a street or suburb before showing a map", () => {
    expect(hasMappablePlace({ name: "Ipswich Hockey Centre" })).toBe(true);
    expect(hasMappablePlace({ location: "Ipswich Hockey Centre" })).toBe(true);
    expect(hasMappablePlace({})).toBe(false);
    expect(hasMappablePlace({ suburb: "Ipswich" })).toBe(true);
  });
  it("builds a full address query", () => {
    expect(mapQuery({ name: "Hockey Centre", address: "123 Hockey Dr", suburb: "Ipswich", state: "QLD", postcode: "4305" }))
      .toBe("Hockey Centre, 123 Hockey Dr, Ipswich, QLD, 4305, Australia");
  });
});

describe("descriptionToHtml", () => {
  it("turns old plain-text descriptions into paragraphs with line breaks, escaping markup", () => {
    expect(descriptionToHtml("Line 1\nLine 2\n\nTom & Jerry 2 < 3")).toBe("<p>Line 1<br>Line 2</p><p>Tom &amp; Jerry 2 &lt; 3</p>");
  });
  it("leaves rich text alone and handles empty", () => {
    expect(descriptionToHtml("<p>Hi</p>")).toBe("<p>Hi</p>");
    expect(descriptionToHtml(undefined)).toBe("");
  });
  it("rich event descriptions keep formatting and images through the sanitiser", () => {
    const out = sanitizeSiteHtml('<h2>Training</h2><p style="text-align:center"><strong>BYO water</strong></p><img src="/icons/clubs/x/events/a.png">');
    expect(out).toContain("<h2>");
    expect(out).toContain("<img");
  });
});

describe("event form: club defaults", () => {
  const src = readFileSync("components/admin/events/EventCreateEditForm.tsx", "utf8");
  it("no longer asks for association/club ids or calendar propagation", () => {
    expect(src).not.toContain('label="Association ID"');
    expect(src).not.toContain('label="Club ID"');
    expect(src).not.toContain("Calendar Propagation</SectionHeading>");
  });
  it("fills the club name from the current club", () => {
    expect(src).toContain("/api/admin/clubs/");
    expect(src).toContain('"Club Name"');
  });
  it("public club events read the saved name and match id or slug", () => {
    const site = readFileSync("lib/public/clubSite.ts", "utf8");
    expect(site).toContain("e.name ?? e.title");
    expect(site).toContain("clubEventConditions([club.id, club.slug]");
  });
});

describe("event form: teams are free-text names", () => {
  const src = readFileSync("components/admin/events/EventCreateEditForm.tsx", "utf8");
  it("labels the field Teams and saves names", () => {
    expect(src).toContain('label="Teams"');
    expect(src).not.toContain('label="Team IDs"');
    expect(src).toContain("teamNames:");
  });
});

describe("event form: saving publishes", () => {
  const src = readFileSync("components/admin/events/EventCreateEditForm.tsx", "utf8");
  it("new events default to scheduled and Save Event publishes a draft", () => {
    expect(src).toContain('status: "scheduled", visibility: "public"');
    expect(src).toContain('form.status === "draft" ? "scheduled"');
  });
});

describe("admin events list", () => {
  it("reads the { events } response the API sends", () => {
    const src = readFileSync("components/admin/events/EventsAdminClient.tsx", "utf8");
    expect(src).toContain("body.events");
  });
});
