import { describe, expect, it } from "vitest";
import { fuzzyMatch, nextWeek } from "@/lib/public/fuzzy";

describe("fuzzyMatch", () => {
  it("matches word starts, loose spacing and in-order letters", () => {
    expect(fuzzyMatch("", "BHL 1")).toBe(true);
    expect(fuzzyMatch("u13 gi", "U13 Girls")).toBe(true);
    expect(fuzzyMatch("bhl3", "BHL 3")).toBe(true);
    expect(fuzzyMatch("wom", "Women's League")).toBe(true);
    expect(fuzzyMatch("mhl", "BHL 1")).toBe(false);
  });
});

describe("nextWeek", () => {
  const now = new Date("2026-12-09T00:00:00Z");
  const g = (d: string) => ({ dateTime: d });
  it("keeps the coming 7 days, in order", () => {
    const out = nextWeek([g("2026-12-20T00:00:00Z"), g("2026-12-12T00:00:00Z"), g("2026-12-10T00:00:00Z"), g("2026-12-01T00:00:00Z")], now);
    expect(out.map((x) => x.dateTime)).toEqual(["2026-12-10T00:00:00Z", "2026-12-12T00:00:00Z"]);
  });
  it("falls back to the next round when nothing is this week", () => {
    const out = nextWeek([g("2027-01-20T00:00:00Z"), g("2027-01-22T00:00:00Z"), g("2027-02-20T00:00:00Z")], now);
    expect(out).toHaveLength(2);
  });
});
