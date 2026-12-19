import { describe, expect, it } from "vitest";
import { writableDb, type Doc } from "../helpers/writableDb";
import { playerPool, pointsFor, saveSquad, scoreFixtures, squadBoard, squadView } from "@/lib/fantasy/squad";
import { leagueIdFor } from "@/lib/fantasy/service";
import { canPlayFantasy } from "@/lib/fantasy/squadOptIn";

const LID = leagueIdFor("sc1");
const adult = "1990-01-01";
const member = (id: string, extra: Doc = {}, dob = adult, position = "Midfield"): Doc => ({ memberId: id, personalInfo: { firstName: id, lastName: "X", dateOfBirth: dob }, privacy: { fantasyPlayer: true }, teamRegistrations: [{ teamId: "H", status: "active", position }], ...extra });

const world = (): Record<string, Doc[]> => ({
  fantasy_leagues: [{ leagueId: LID, seasonCompetitionId: "sc1", enabled: true, squad: { enabled: true, cap: 100 } }],
  fantasy_joins: [], fantasy_squad_picks: [], fantasy_hidden: [],
  league_fixtures: [
    { fixtureId: "f1", seasonCompetitionId: "sc1", published: true, round: 1, scheduledStart: "2026-05-01T00:00:00Z", homeTeamId: "H", awayTeamId: "A", status: "completed", result: { homeScore: 1, awayScore: 0 },
      matchEvents: [{ kind: "goal", memberId: "p1", teamId: "H", origin: "field" }, { kind: "yellow_card", memberId: "p2", teamId: "H" }] },
    { fixtureId: "f2", seasonCompetitionId: "sc1", published: true, round: 2, scheduledStart: "2026-05-08T00:00:00Z", homeTeamId: "H", awayTeamId: "A", status: "scheduled" },
  ],
  fixture_lineups: [{ fixtureId: "f1", teamId: "H", players: [{ memberId: "p1" }, { memberId: "p2" }, { memberId: "gk", isGoalkeeper: true }, { memberId: "bench", didNotPlay: true }] }],
  match_vote_rounds: [{ fixtureId: "f1", teamId: "H", kind: "team", status: "closed", tally: [{ memberId: "p2", points: 5 }, { memberId: "p1", points: 3 }] }],
  teams: [{ teamId: "H", name: "Home" }, { teamId: "A", name: "Away" }],
  members: [
    member("p1", {}, adult, "Forward"), member("p2", {}, adult, "Defence"), member("gk", {}, adult, "Goalkeeper"), member("bench", {}, adult, "Defence"), member("nopos", {}, adult, ""),
    member("kid", {}, "2012-01-01"), member("prot", { privacy: { fantasyPlayer: true, protected: true } }), member("out", { privacy: {} }),
    ...Array.from({ length: 8 }, (_, i) => member(`x${i}`, {}, adult, i < 4 ? "Midfield" : i < 6 ? "Forward" : "Defence")),
  ],
  fan_accounts: [{ fanId: "f", nickname: "Fan", status: "active" }],
});

describe("squad game", () => {
  it("only adults who opted in and aren't protected can be in the pool", async () => {
    const db = writableDb(world());
    const pool = await playerPool(db as never, world().fantasy_leagues[0], undefined, new Date("2026-06-01"));
    const ids = pool.map((p) => p.memberId);
    expect(ids).toEqual(expect.arrayContaining(["p1", "p2", "gk"]));
    expect(ids).toContain("nopos"); // no recorded position: in the pool, fills any line
    for (const no of ["kid", "prot", "out"]) expect(ids).not.toContain(no);
    expect(canPlayFantasy("2012-01-01")).toBe(false);
    expect(canPlayFantasy(adult, true)).toBe(false);
    expect(canPlayFantasy(undefined)).toBe(false);
  });

  it("scores goals, cards, best on ground and the keeper's clean sheet from real games", async () => {
    const db = writableDb(world());
    const s = await scoreFixtures(db as never, world().fantasy_leagues[0]);
    const r1 = s.rounds.find((r) => r.key === "r1")!;
    expect(r1.points.get("p1")).toBe(2 + 2); // field goal + second place on ground
    expect(r1.points.get("p2")).toBe(-2 + 3); // yellow card, best on ground
    expect(r1.points.get("gk")).toBe(3); // clean sheet
    expect(r1.points.has("bench")).toBe(false);
    expect(s.rounds.find((r) => r.key === "r2")).toBeUndefined(); // unplayed
  });

  it("saves a squad of 11 inside the cap and counts it for rounds that started after it was picked", async () => {
    const db = writableDb(world());
    const ids = ["gk", "p2", "bench", "x6", "x0", "x1", "x2", "x3", "p1", "x4", "x5"];
    const bad = await saveSquad(db as never, { fanId: "f", leagueId: LID, playerIds: ids.slice(0, 10), now: new Date("2026-04-01") });
    expect(bad.ok).toBe(false);
    const ok = await saveSquad(db as never, { fanId: "f", leagueId: LID, playerIds: ids, now: new Date("2026-04-01") });
    expect(ok.ok).toBe(true);
    const v = await squadView(db as never, LID, "f", new Date("2026-06-01"));
    expect(v?.mine?.playerIds).toHaveLength(11);
    expect(v?.mine?.points).toBe(4 + 1 + 3); // p1 4, p2 1, gk 3
    // a squad picked after round 1 began doesn't count for round 1
    const s = await scoreFixtures(db as never, world().fantasy_leagues[0]);
    expect(pointsFor([{ fanId: "f", playerIds: ids, cost: 77, at: "2026-05-02T00:00:00Z" }], s.rounds)).toBe(0);
    const board = await squadBoard(db as never, LID, "f");
    expect(board.rows.map((r) => [r.nickname, r.fanId])).toEqual([["Fan", "me"]]);
  });
});
