import { describe, expect, it } from "vitest";
import { cleanLink, cleanPath } from "@/lib/analytics/siteStats";
import { siteStatsReport } from "@/lib/insights/sitestats";

describe("site stats cleaning", () => {
  it("keeps only the path and host, never queries", () => {
    expect(cleanPath("/clubs/abc/?token=1#x")).toBe("/clubs/abc");
    expect(cleanPath("//evil.com")).toBeNull();
    expect(cleanLink("https://www.example.com/sponsor/?utm=1")).toBe("example.com/sponsor");
    expect(cleanLink("javascript:alert(1)")).toBeNull();
  });
});
describe("siteStatsReport", () => {
  const rows = [
    { day: "2027-03-01", scopeType: "club", scopeId: "c1", kind: "page", ref: "/", count: 5 },
    { day: "2027-03-02", scopeType: "club", scopeId: "c1", kind: "page", ref: "/", count: 3 },
    { day: "2027-03-02", scopeType: "club", scopeId: "c2", kind: "link", ref: "x.com/a", label: "X", count: 2 },
    ...["a", "b", "c", "d", "e", "f"].map((id, i) => ({ day: "2027-03-02", scopeType: "club", scopeId: "c1", kind: "player", ref: id, label: `P${id}`, division: "U12", count: 10 - i })),
    { day: "2027-03-02", scopeType: "club", scopeId: "c1", kind: "player", ref: "z", label: "Pz", division: "U14", count: 1 },
    { day: "2026-01-01", scopeType: "club", scopeId: "c1", kind: "page", ref: "/old", count: 99 },
  ];
  const r = siteStatsReport({ from: "2027-01-01", to: "2027-06-30", rows, sponsorRows: [{ day: "2027-03-01", scopeType: "club", scopeId: "c1", partnerRef: "p", label: "Acme", clicks: 2, impressions: 40 }], clubName: (id) => ({ c1: "Reds", c2: "Blues" }[id] ?? null) });
  it("totals within the period only", () => { expect(r.totals.pageViews).toBe(8); expect(r.totals.sponsorClicks).toBe(2); expect(r.sponsors[0].ctrPct).toBe(5); });
  it("gives the top 5 players overall and per division", () => {
    expect(r.topPlayers).toHaveLength(5); expect(r.topPlayers[0].name).toBe("Pa");
    expect(r.playersByDivision.find((d) => d.division === "U12")!.players).toHaveLength(5);
    expect(r.playersByDivision.find((d) => d.division === "U14")!.players[0].name).toBe("Pz");
  });
  it("breaks down by club", () => { expect(r.byClub.find((c) => c.name === "Reds")!.pageViews).toBe(8); expect(r.byClub.find((c) => c.name === "Blues")!.linkClicks).toBe(2); });
});
