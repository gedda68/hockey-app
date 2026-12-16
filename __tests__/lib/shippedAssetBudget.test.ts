import { execSync } from "node:child_process";
import { statSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Images shipped inside the site (public/) are fetched by visitors as they are. This stops big ones being added:
// anything over the limit is listed here, and the list may only get shorter. Shrink or move a file, then delete its line.
const LIMIT_BYTES = 1_000_000;
const KNOWN_OVER_LIMIT = new Set([
  "public/icons/home-gallery/association-bha/1796965011593-brisbanemens.jpg",
  "public/icons/home-gallery/association-bha/1796967361524-brisbanemens.jpg",
  "public/icons/home-gallery/association-bha/1796969504439-U182026.jpg",
  "public/icons/home-gallery/association-brisbane-hockey/1776469100001-Thomas_Labrador_U15_Grand_Final_Aug_2015_12.jpg",
  "public/member-photos/1769412580136-b18ytz.jpg",
  "public/member-photos/1770513921430-6j02ys.png",
  "public/uploads/1769412580136-b18ytz.jpg",
  "public/uploads/news/news-1771156752926.jpeg",
]);

describe("shipped image budget", () => {
  it("adds no new image over 1 MB", () => {
    const files = execSync("git ls-files public", { encoding: "utf8" }).split("\n").filter((f) => /\.(jpe?g|png|gif|webp)$/i.test(f));
    const big = files.filter((f) => { try { return statSync(f).size > LIMIT_BYTES; } catch { return false; } });
    const fresh = big.filter((f) => !KNOWN_OVER_LIMIT.has(f));
    expect(fresh, `New images over ${LIMIT_BYTES / 1e6} MB: shrink them (aim for under 300 KB)`).toEqual([]);
  });
});
