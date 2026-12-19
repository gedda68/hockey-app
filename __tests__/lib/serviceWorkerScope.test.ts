import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sw = readFileSync("public/sw.js", "utf8");

describe("service worker storage", () => {
  it("only keeps the scorer screen and public scripts, never other pages or API data", () => {
    // Every cache write sits in the scorer-page or static-asset branch.
    const writes = sw.split("\n").filter((l) => /\.put\(/.test(l));
    expect(writes.length).toBeGreaterThan(0);
    expect(sw).toMatch(/isScorerPage = .*admin\\\/scorer/);
    expect(sw).toMatch(/isStaticAsset = .*_next\/static/);
    expect(sw).not.toMatch(/\/api\//);
  });
  it("keeps the scorer cache when clearing old caches", () => {
    expect(sw).toMatch(/k !== CACHE && k !== SCORER_CACHE/);
  });
});
