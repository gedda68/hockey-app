import { describe, expect, it } from "vitest";
import { isMapSrc, mapHtml } from "@/lib/public/mapEmbed";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("mapEmbed", () => {
  it("builds a map from an address", () => {
    expect(mapHtml("1 Main St, Brisbane")).toContain("https://www.google.com/maps?q=1%20Main%20St%2C%20Brisbane&output=embed");
  });
  it("accepts a Google Maps place link and embed code, rejects others", () => {
    expect(mapHtml("https://www.google.com/maps/place/Commercial+Hockey+Club/@-27,153,15z")).toContain("q=Commercial%20Hockey%20Club");
    expect(mapHtml('<iframe src="https://www.google.com/maps/embed?pb=!1m18" width="600"></iframe>')).toContain("maps/embed?pb=");
    expect(mapHtml("https://evil.example/maps")).toBeNull();
    expect(mapHtml("")).toBeNull();
    expect(isMapSrc("https://www.google.com/search?q=x")).toBe(false);
  });
  it("sanitiser keeps maps and drops other google iframes", () => {
    expect(sanitizeSiteHtml(mapHtml("Brisbane")!)).toContain("<iframe");
    expect(sanitizeSiteHtml('<iframe src="https://www.google.com/search?q=x"></iframe>')).not.toContain("iframe");
    expect(sanitizeSiteHtml('<iframe src="https://evil.example/maps"></iframe>')).not.toContain("iframe");
  });
});
