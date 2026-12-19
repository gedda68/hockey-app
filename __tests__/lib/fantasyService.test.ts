import { describe, expect, it } from "vitest";
import { writableDb, type Doc } from "../helpers/writableDb";
import { joinLeague, leagueIdFor, leagueView, leaveLeague, openLeagues, removeFanFromLeagues, saveTips, scoreLeague, setLeague } from "@/lib/fantasy/service";

const NOW = new Date("2027-03-05T00:00:00Z");
const SC = "sc1";
const LID = leagueIdFor(SC);
const world = (over: Record<string, Doc[]> = {}): Record<string, Doc[]> => ({
  season_competitions: [{ seasonCompetitionId: SC, name: "Winter 2027", owningAssociationId: "bha" }, { seasonCompetitionId: "other", name: "Not ours", owningAssociationId: "gha" }],
  associations: [{ associationId: "bha", name: "Brisbane Hockey" }],
  teams: [{ teamId: "t1", name: "Reds" }, { teamId: "t2", name: "Blues" }],
  league_fixtures: [
    { fixtureId: "f1", seasonCompetitionId: SC, published: true, homeTeamId: "t1", awayTeamId: "t2", scheduledStart: "2027-03-06T01:00:00Z", round: 1 },
    { fixtureId: "f2", seasonCompetitionId: SC, published: true, homeTeamId: "t2", awayTeamId: "t1", scheduledStart: "2027-03-01T01:00:00Z", round: 1, status: "completed", result: { homeScore: 2, awayScore: 1 } },
    { fixtureId: "f3", seasonCompetitionId: SC, published: false, homeTeamId: "t1", awayTeamId: "t2", scheduledStart: "2027-03-07T01:00:00Z" },
  ],
  fantasy_leagues: [], fantasy_joins: [], fantasy_tips: [],
  ...over,
});
const on = async (db: ReturnType<typeof writableDb>) => setLeague(db as never, { associationId: "bha", seasonCompetitionId: SC, settings: { enabled: true }, by: "u", now: NOW });

describe("fantasy leagues", () => {
  it("only an association's own competition can have a league, and it shows publicly only while on", async () => {
    const db = writableDb(world());
    expect((await setLeague(db as never, { associationId: "bha", seasonCompetitionId: "other", settings: { enabled: true }, by: "u" })).ok).toBe(false);
    expect((await openLeagues(db as never, null))).toHaveLength(0);
    await on(db);
    const l = await openLeagues(db as never, null);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ leagueId: LID, association: "Brisbane Hockey", players: 0, joined: false });
    await setLeague(db as never, { associationId: "bha", seasonCompetitionId: SC, settings: { enabled: false }, by: "u" });
    expect(await openLeagues(db as never, null)).toHaveLength(0);
  });

  it("needs a join before tipping, locks games that have started, and skips unpublished games", async () => {
    const db = writableDb(world());
    await on(db);
    const tip = { fixtureId: "f1", pick: "home" };
    expect((await saveTips(db as never, { fanId: "a", leagueId: LID, tips: [tip], now: NOW })).ok).toBe(false);
    await joinLeague(db as never, "a", LID, NOW);
    const r = await saveTips(db as never, { fanId: "a", leagueId: LID, tips: [tip, { fixtureId: "f2", pick: "home" }, { fixtureId: "f3", pick: "home" }, { fixtureId: "f1", pick: "nonsense" }], now: NOW });
    if (!r.ok) throw new Error("expected ok");
    expect(r.saved).toEqual(["f1"]);
    expect(r.rejected.map((x) => x.fixtureId).sort()).toEqual(["f1", "f2", "f3"]);
  });

  it("scores finished games once, rescoring only when the result changes, and a fan can join several leagues", async () => {
    const db = writableDb(world({ season_competitions: [{ seasonCompetitionId: SC, name: "Winter", owningAssociationId: "bha" }, { seasonCompetitionId: "sc2", name: "Summer", owningAssociationId: "bha" }] }));
    await on(db);
    await setLeague(db as never, { associationId: "bha", seasonCompetitionId: "sc2", settings: { enabled: true }, by: "u" });
    await joinLeague(db as never, "a", LID, NOW);
    await joinLeague(db as never, "a", leagueIdFor("sc2"), NOW);
    await joinLeague(db as never, "a", LID, NOW); // twice is fine
    expect((await openLeagues(db as never, "a")).filter((l) => l.joined)).toHaveLength(2);
    // The tip on the finished game f2 is entered before it started.
    await (db as never as { collection: (n: string) => { insertOne: (d: Doc) => Promise<unknown> } }).collection("fantasy_tips").insertOne({ leagueId: LID, fanId: "a", fixtureId: "f2", pick: "home", homeScore: 2, awayScore: 1 });
    expect(await scoreLeague(db as never, LID, NOW)).toBe(1);
    expect(await scoreLeague(db as never, LID, NOW)).toBe(0);
    const v = await leagueView(db as never, LID, "a", NOW);
    expect(v?.mine).toMatchObject({ points: 5, correct: 1, tipped: 1, scored: 1 });
    expect(v?.fixtures.map((f) => f.fixtureId)).toEqual(["f2", "f1"]);
    expect(v?.fixtures[0]).toMatchObject({ home: "Blues", away: "Reds", locked: true });
  });

  it("leaving a league removes the fan's tips, and deleting an account removes them everywhere", async () => {
    const db = writableDb(world());
    await on(db);
    await joinLeague(db as never, "a", LID, NOW);
    await saveTips(db as never, { fanId: "a", leagueId: LID, tips: [{ fixtureId: "f1", pick: "away" }], now: NOW });
    await leaveLeague(db as never, "a", LID);
    expect((await leagueView(db as never, LID, "a", NOW))?.joined).toBe(false);
    await joinLeague(db as never, "b", LID, NOW);
    await saveTips(db as never, { fanId: "b", leagueId: LID, tips: [{ fixtureId: "f1", pick: "away" }], now: NOW });
    await removeFanFromLeagues(db as never, "b");
    expect((await openLeagues(db as never, null))[0].players).toBe(0);
  });
});
