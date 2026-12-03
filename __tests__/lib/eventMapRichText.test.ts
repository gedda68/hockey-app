import { describe, expect, it } from "vitest";
import { hasMappablePlace, mapQuery } from "@/components/events/EventMap";
import { descriptionToHtml } from "@/lib/utils/richText";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("event map", () => {
  it("needs a street or suburb before showing a map", () => {
    expect(hasMappablePlace({ name: "Ipswich Hockey Centre" })).toBe(false);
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
