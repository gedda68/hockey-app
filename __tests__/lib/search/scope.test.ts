import { describe, expect, it } from "vitest";
import { scopeFromPath, scopeFromQuery, searchTarget } from "@/lib/search/scope";
import { rosterOnlyHits } from "@/lib/search/playerSearch";

describe("search scope", () => {
  it("takes the club or association from the page the person is on", () => {
    expect(scopeFromPath("/clubs/chc/teams")).toEqual({ kind: "club", key: "chc" });
    expect(scopeFromPath("/associations/bha")).toEqual({ kind: "assoc", key: "bha" });
    expect(scopeFromPath("/search")).toBeNull();
    expect(scopeFromPath("/")).toBeNull();
  });
  it("keeps the scope on the search page's own address", () => {
    expect(scopeFromQuery(new URLSearchParams("q=a&club=chc"))).toEqual({ kind: "club", key: "chc" });
    expect(scopeFromQuery(new URLSearchParams("assoc=bha"))).toEqual({ kind: "assoc", key: "bha" });
    expect(scopeFromQuery(new URLSearchParams("q=a"))).toBeNull();
  });
  it("stays within the club or association unless Everywhere is chosen", () => {
    const club = { kind: "club", key: "chc" } as const, assoc = { kind: "assoc", key: "bha" } as const;
    expect(searchTarget("ged", { scope: club, everywhere: false, fallbackAction: "/search" })).toBe("/clubs/chc/search?q=ged");
    expect(searchTarget("ged", { scope: assoc, everywhere: false, fallbackAction: "/search" })).toBe("/search?q=ged&assoc=bha");
    expect(searchTarget("ged", { scope: club, everywhere: true, fallbackAction: "/search" })).toBe("/search?q=ged&all=1");
    expect(searchTarget("ged", { scope: null, everywhere: false, fallbackAction: "/clubs/x/search" })).toBe("/clubs/x/search?q=ged");
  });
});

describe("people named on a club's public team pages", () => {
  const teams = [{ teamId: "t1", clubId: "club-chc", displayName: "Commercial MHL 3", roster: [{ memberId: "m1" }, { memberId: "m2" }] }, { teamId: "t2", clubId: "club-chc", name: "Commercial MHL 5", roster: [{ memberId: "m1" }] }];
  it("finds them with their team names and no player page", () => {
    const hits = rosterOnlyHits([{ memberId: "m1", displayName: "Ged Aitchison" }, { memberId: "m9", displayName: "Not Listed" }], teams);
    expect(hits).toEqual([{ memberId: "m1", displayName: "Ged Aitchison", teamNames: ["Commercial MHL 3", "Commercial MHL 5"], seasonCount: 0, rosterOnly: true, clubId: "club-chc" }]);
  });
});

import { teamsListingPeople } from "@/lib/search/playerSearch";
import type { Db } from "mongodb";

describe("teams that list a person on their public page", () => {
  const rows: Record<string, Array<Record<string, unknown>>> = {
    teams: [{ teamId: "t1", clubId: "c", displayName: "MHL 3" }, { teamId: "t2", clubId: "c", displayName: "MHL 5" }, { teamId: "t3", clubId: "c", displayName: "MHL 7" }],
    fixture_lineups: [{ teamId: "t2", players: [{ memberId: "gedda" }, { memberId: "benched", didNotPlay: true }], staff: [{ memberId: "mitch" }] }],
  };
  const db = { collection: (n: string) => ({ find: () => { const c = { project: () => c, limit: () => c, toArray: async () => rows[n] }; return c; } }) } as unknown as Db;
  it("counts people named in a team sheet, as a player who played or as staff, not those who did not play", async () => {
    const t = await teamsListingPeople(db, ["c"], ["gedda", "mitch", "benched", "nobody"]);
    expect(t.map((x) => x.teamId)).toEqual(["t2"]);
    const found = (id: string) => ((t[0].roster as Array<{ memberId: string }>).some((r) => r.memberId === id));
    expect([found("gedda"), found("mitch")]).toEqual([true, true]);
  });
});
