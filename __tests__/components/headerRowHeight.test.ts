import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEADER_ROW_HEIGHT } from "@/components/website/HeaderSearch";

// The search box and the results ticker share one row on every club and association site. They must stay the same height.
describe("header row", () => {
  it("gives the ticker and the search box the same fixed height", () => {
    const ticker = readFileSync("components/website/home/HomeResultsTicker.tsx", "utf8");
    expect(ticker).toContain(HEADER_ROW_HEIGHT);
  });
  it("shows the box on both the association/main header and the club banner", () => {
    for (const f of ["components/layout/TopNavbar.tsx", "components/clubs/ClubBanner.tsx"]) expect(readFileSync(f, "utf8")).toContain("<HeaderSearch");
  });
  it("the results page has no search box of its own", () => {
    const page = readFileSync("components/website/search/SearchClient.tsx", "utf8");
    expect(page).not.toContain("<input");
    expect(page).toContain('title="Results"');
  });
});
