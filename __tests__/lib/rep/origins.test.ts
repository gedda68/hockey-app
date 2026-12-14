import { describe, it, expect } from "vitest";
import { associationOrigin, clubOrigin, originKey, stripRosterOrigins } from "@/lib/rep/origins";
import { buildTeamHistory } from "@/lib/people/personPage";
import { sortAndDedupe } from "@/lib/people/repHistory";

describe("origins", () => {
  it("club badge uses the club logo and colours", () => {
    const o = clubOrigin({ id: "c1", name: "Easts", logo: "/e.png", colors: { primaryColor: "#111111", secondaryColor: "#eeeeee" } });
    expect(o).toMatchObject({ kind: "club", name: "Easts", logo: "/e.png", primary: "#111111", secondary: "#eeeeee" });
  });
  it("association badge uses branding, with defaults", () => {
    expect(associationOrigin({ associationId: "a1", name: "BHA", branding: { logoUrl: "/b.png", primaryColor: "#222222" } })).toMatchObject({ kind: "association", logo: "/b.png", primary: "#222222" });
    expect(associationOrigin({ associationId: "a2", name: "X" }).primary).toBe("#06054e");
  });
  it("keys by member id, else name and club", () => {
    expect(originKey({ playerId: "m1", name: "A" })).toBe("m:m1");
    expect(originKey({ name: "Ann  Lee", club: "Easts!" })).toBe("n:ann lee|easts");
  });
  it("strips looked-up origins before saving", () => {
    const r = stripRosterOrigins({ teams: [{ name: "A", players: [{ name: "x", origin: { id: "1" } }] }], shadowPlayers: [{ name: "y", origin: {} }], withdrawn: [] });
    expect(JSON.stringify(r)).not.toContain("origin");
  });
});

describe("team history", () => {
  it("lists each rep selection once, newest first", () => {
    const rows = sortAndDedupe([
      { season: "2025", level: "Brisbane", ageGroup: "U16", team: "A", reserve: false },
      { season: "2026", level: "Queensland", ageGroup: "U18", team: null, reserve: true },
      { season: "2025", level: "Brisbane", ageGroup: "U16", team: "A", reserve: false },
    ]);
    expect(rows.map((r) => r.season)).toEqual(["2026", "2025"]);
  });
  it("puts club and representative teams together", () => {
    const t = buildTeamHistory(
      [{ key: "player", label: "Player", total: 3, matches: [], seasons: [{ season: "2025", competition: "Premier", team: "Easts 1", matches: 3 }] }],
      [{ season: "2026", level: "Queensland", ageGroup: "U18", team: null, reserve: true }],
    );
    expect(t[0]).toMatchObject({ season: "2026", level: "Representative", competition: "Reserve" });
    expect(t[1]).toMatchObject({ level: "Club", team: "Easts 1", matches: 3 });
  });
});
