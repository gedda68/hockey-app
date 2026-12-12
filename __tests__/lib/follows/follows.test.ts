import { describe, it, expect } from "vitest";
import { FollowBody, badgeCounts, followKey, hrefFor, isUnder18, refsForFixture, wants } from "@/lib/follows/follows";

describe("refsForFixture", () => {
  it("lists the match, both teams and clubs, the competition, association and tournament, once each", () => {
    expect(refsForFixture({ fixtureId: "F", homeTeamId: "H", awayTeamId: "A", homeClubId: "C", awayClubId: "C", seasonCompetitionId: "SC", owningAssociationId: "AS", tournamentId: "T" }))
      .toEqual(["match:F", "team:H", "team:A", "club:C", "competition:SC", "association:AS", "tournament:T"]);
  });
  it("leaves out what is missing", () => {
    expect(refsForFixture({ fixtureId: "F", homeTeamId: "H", awayTeamId: null })).toEqual(["match:F", "team:H"]);
  });
});

describe("settings", () => {
  it("goals alerts need goals on; full time reaches goals or results", () => {
    expect(wants({ goals: true, results: false }, "goal")).toBe(true);
    expect(wants({ goals: false, results: true }, "goal")).toBe(false);
    expect(wants({ goals: false, results: true }, "fulltime")).toBe(true);
    expect(wants({ goals: false, results: false }, "fulltime")).toBe(false);
  });
});

describe("people", () => {
  const now = new Date("2026-12-12T00:00:00Z");
  it("treats under 18s and unknown ages as children", () => {
    expect(isUnder18("2010-01-01", now)).toBe(true);
    expect(isUnder18("2008-12-13", now)).toBe(true);
    expect(isUnder18("2008-12-12", now)).toBe(false);
    expect(isUnder18("1990-05-05", now)).toBe(false);
    expect(isUnder18(undefined, now)).toBe(true);
    expect(isUnder18("not a date", now)).toBe(true);
  });
});

describe("badges and links", () => {
  it("counts unread alerts per follow", () => {
    expect(badgeCounts([{ refs: ["match:F", "team:H"] }, { refs: ["team:H"] }, {}])).toEqual({ "match:F": 1, "team:H": 2 });
  });
  it("links to public pages where there are some", () => {
    expect(hrefFor("match", "F 1")).toBe("/competitions/matches/F%201");
    expect(hrefFor("team", "H")).toBeNull();
    expect(followKey("club", "C")).toBe("club:C");
  });
});

describe("FollowBody", () => {
  it("accepts the known kinds only and no extra fields", () => {
    expect(FollowBody.safeParse({ kind: "team", targetId: "H" }).success).toBe(true);
    expect(FollowBody.safeParse({ kind: "venue", targetId: "V" }).success).toBe(false);
    expect(FollowBody.safeParse({ kind: "team", targetId: "H", x: 1 }).success).toBe(false);
    expect(FollowBody.safeParse({ kind: "team", targetId: "" }).success).toBe(false);
  });
});
