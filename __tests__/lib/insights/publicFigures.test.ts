import { describe, expect, it } from "vitest";
import { cleanKeys, publishable, MIN_SHOWN, FIGURES } from "@/lib/insights/publicFigures";

describe("public figures", () => {
  it("keeps only known figure keys, in catalogue order", () => {
    expect(cleanKeys(["teams", "bogus", "members"])).toEqual(["members", "teams"]);
    expect(cleanKeys("members")).toEqual([]);
    expect(cleanKeys(undefined)).toEqual([]);
  });
  it("holds back small numbers", () => {
    expect(publishable(MIN_SHOWN - 1)).toBe(false);
    expect(publishable(0)).toBe(false);
    expect(publishable(MIN_SHOWN)).toBe(true);
    expect(publishable(null)).toBe(false);
    expect(publishable(NaN)).toBe(false);
  });
  it("offers counts only", () => {
    expect(FIGURES.map((f) => f.key)).toEqual(["members", "players", "teams", "volunteers", "volunteerHours"]);
  });
});
