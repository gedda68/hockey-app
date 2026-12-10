import { describe, expect, it } from "vitest";
import { canBeListed, optedInHits } from "@/lib/search/memberOptIn";

const on = new Date("2026-12-10T00:00:00Z");
const name = (m: Record<string, unknown>) => String((m.personalInfo as { firstName?: string })?.firstName ?? "");
const mem = (id: string, dob: string | undefined, listed: unknown) => ({ memberId: id, privacy: { listedInClubSearch: listed }, personalInfo: { firstName: id, dateOfBirth: dob }, membership: { clubId: "club-chc" } });

describe("member opt-in to club search", () => {
  it("only adults with a known birth date can be listed", () => {
    expect(canBeListed("1980-01-01", on)).toBe(true);
    expect(canBeListed("2010-01-01", on)).toBe(false);
    expect(canBeListed("2008-12-11", on)).toBe(false);
    expect(canBeListed("2008-12-10", on)).toBe(true);
    expect(canBeListed(undefined, on)).toBe(false);
  });
  it("lists only members who switched it on, and never under 18s", () => {
    const hits = optedInHits([mem("A", "1980-01-01", true), mem("B", "1980-01-01", false), mem("C", "1980-01-01", undefined), mem("D", "2012-01-01", true), mem("E", undefined, true)], name, on);
    expect(hits.map((h) => h.memberId)).toEqual(["A"]);
    expect(hits[0].clubId).toBe("club-chc");
  });
});
