import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The slideshow advances on a timer. If it used scrollIntoView it would drag the whole page back up to the gallery
// each time, so visitors couldn't stay at the bottom of the home page.
describe("home gallery", () => {
  it("never scrolls the page when it advances", () => {
    const src = readFileSync("components/website/home/HomeHeroGallery.tsx", "utf8");
    expect(src).not.toMatch(/scrollIntoView\(/);
    expect(src).not.toMatch(/window\.scrollTo\(/);
  });
});
