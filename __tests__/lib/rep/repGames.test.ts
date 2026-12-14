import { describe, it, expect } from "vitest";
import { buildSheet, lineForTournament } from "@/lib/tournaments/repMatchStats";
import { combineStats } from "@/lib/people/repHistory";
import { photoMayShow } from "@/lib/people/bioAccess";

const ids = { home: "eH", away: "eA" };
let n = 0; const nid = () => `ev${++n}`;

describe("match sheet", () => {
  it("only squad members can play, and only players can score", () => {
    expect("error" in buildSheet({ homePlayerIds: ["x"], awayPlayerIds: [], events: [] }, { home: ["a"], away: [] }, ids, nid)).toBe(true);
    expect("error" in buildSheet({ homePlayerIds: ["a"], awayPlayerIds: [], events: [{ kind: "goal", side: "home", memberId: "b" }] }, { home: ["a", "b"], away: [] }, ids, nid)).toBe(true);
    const ok = buildSheet({ homePlayerIds: ["a", "b"], awayPlayerIds: ["c"], events: [{ kind: "goal", side: "home", memberId: "a", assistMemberId: "b" }] }, { home: ["a", "b"], away: ["c"] }, ids, nid);
    expect("error" in ok).toBe(false);
    if (!("error" in ok)) { expect(ok.playerIds).toEqual(["a", "b", "c"]); expect(ok.matchEvents[0].teamId).toBe("eH"); }
  });
  it("counts games and goals for one tournament", () => {
    const fx = [
      { fixtureId: "1", homeEntryId: "eH", awayEntryId: "eA", homeTeamName: "Brisbane", awayTeamName: "Gold Coast", playerIds: ["a", "c"], homePlayerIds: ["a"], awayPlayerIds: ["c"], result: { homeScore: 2, awayScore: 0 }, status: "completed", matchEvents: [{ eventId: "e1", kind: "goal", teamId: "eH", memberId: "a" }, { eventId: "e2", kind: "goal", teamId: "eH", memberId: "a" }] },
      { fixtureId: "2", homeEntryId: "eH", awayEntryId: "eA", homeTeamName: "Brisbane", awayTeamName: "Gold Coast", playerIds: ["a"], homePlayerIds: ["a"], awayPlayerIds: [], result: { homeScore: 1, awayScore: 1 }, status: "completed", matchEvents: [{ eventId: "e3", kind: "goal", teamId: "eH", memberId: "a" }] },
      { fixtureId: "3", homeEntryId: "eH", awayEntryId: "eA", playerIds: ["a"], homePlayerIds: ["a"], awayPlayerIds: [], result: null, status: "scheduled", matchEvents: [] },
    ];
    const r = lineForTournament("a", fx, false);
    expect(r.team).toBe("Brisbane");
    expect(r.line).toMatchObject({ matches: 2, goals: 3 });
  });
  it("adds rep events to club totals, this year and all time", () => {
    const z = { matches: 0, goals: 0, assists: 0, gkSaves: 0, green: 0, yellow: 0, red: 0 };
    const club = { ...z, matches: 17, goals: 12 };
    const ev = (season: string, matches: number, goals: number) => ({ tournamentId: season + matches, title: "T", season, level: "", ageGroup: "", team: "", line: { ...z, matches, goals } });
    const s = combineStats("2026", club, club, [ev("2026", 6, 3), ev("2026", 8, 5), ev("2025", 4, 1)]);
    expect(s.thisYear).toMatchObject({ matches: 31, goals: 20 });
    expect(s.allTime).toMatchObject({ matches: 35, goals: 21 });
  });
});

describe("photo permission", () => {
  const adult = { personalInfo: { dateOfBirth: "1990-01-01", photoUrl: "data:image/png;base64,AA" }, privacy: {} };
  it("adults must switch it on", () => {
    expect(photoMayShow(adult, [])).toBeUndefined();
    expect(photoMayShow({ ...adult, privacy: { photoPublic: true } }, [])).toBeTruthy();
  });
  it("a child needs guardian photo consent", () => {
    const kid = { personalInfo: { dateOfBirth: new Date(Date.now() - 12 * 365.25 * 864e5).toISOString(), photoUrl: "data:image/png;base64,AA" }, privacy: { photoPublic: true } };
    expect(photoMayShow(kid, [])).toBeUndefined();
    expect(photoMayShow(kid, [{ purposes: ["photos_media"], grantedAt: "2026-01-01" }])).toBeTruthy();
  });
  it("no photo on file means initials", () => {
    expect(photoMayShow({ personalInfo: { dateOfBirth: "1990-01-01" }, privacy: { photoPublic: true } }, [])).toBeUndefined();
  });
});
