import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, spanOfStarts, tournamentSpanIssues } from "@/lib/officiating/officialRules";
import { suggestUmpires, type UmpMatch } from "@/lib/draw/umpires";
import { evaluateFixtureUmpireAssignments } from "@/lib/officiating/umpireCoiAndAvailability";

const span = { seasonCompetitionId: "carnival", name: "State Carnival", fromDay: "2026-06-06", toDay: "2026-06-08" };

describe("tournament span rule", () => {
  it("finds a tournament's first and last day", () => {
    expect(spanOfStarts(["2026-06-07T09:00:00+10:00", "2026-06-06T08:00:00+10:00", "2026-06-08T14:00:00+10:00", null])).toEqual({ fromDay: "2026-06-06", toDay: "2026-06-08" });
    expect(spanOfStarts([])).toBeNull();
  });
  it("blocks other competitions on every day of the tournament, even days with no match for them", () => {
    for (const start of ["2026-06-06T08:00:00+10:00", "2026-06-07T15:00:00+10:00", "2026-06-08T18:00:00+10:00"]) {
      expect(tournamentSpanIssues({ start, seasonCompetitionId: "league", spans: [span], rules: DEFAULT_RULES })).toHaveLength(1);
    }
  });
  it("allows the day before and after, their own tournament, and an association that turned it off", () => {
    expect(tournamentSpanIssues({ start: "2026-06-05T10:00:00+10:00", seasonCompetitionId: "league", spans: [span], rules: DEFAULT_RULES })).toEqual([]);
    expect(tournamentSpanIssues({ start: "2026-06-09T10:00:00+10:00", seasonCompetitionId: "league", spans: [span], rules: DEFAULT_RULES })).toEqual([]);
    expect(tournamentSpanIssues({ start: "2026-06-07T10:00:00+10:00", seasonCompetitionId: "carnival", spans: [span], rules: DEFAULT_RULES })).toEqual([]);
    expect(tournamentSpanIssues({ start: "2026-06-07T10:00:00+10:00", seasonCompetitionId: "league", spans: [span], rules: { ...DEFAULT_RULES, tournamentExclusive: false } })).toEqual([]);
  });
});

const T = Date.parse("2026-06-06T08:00:00+10:00");
const day = 24 * 3600_000;
const m = (id: string, offsetMs: number, competitionId: string): UmpMatch => ({ id, start: T + offsetMs, end: T + offsetMs + 3000_000, venueId: "v1", homeTeamId: `h${id}`, awayTeamId: `a${id}`, slots: 1, competitionId });

describe("draw: away for the whole tournament", () => {
  const base = { clubOf: {}, offset: "+10:00", minGapMinutes: 120, tournamentCompetitions: new Set(["carnival"]), tournamentSpans: { carnival: { fromDay: "2026-06-06", toDay: "2026-06-08" } } };
  const onCarnivalDay1 = { U1: [{ start: T, end: T + 3000_000, venueId: "v1", competitionId: "carnival" }] };
  it("keeps them off a league match on a later tournament day with no match of their own", () => {
    const r = suggestUmpires([m("l", day + 3600_000, "league")], [{ id: "U1", name: "U1", tier: 1 }], { ...base, busy: onCarnivalDay1 });
    expect(r.suggestions).toEqual([]);
    expect(r.gaps[0].reason).toMatch(/tournament/);
  });
  it("frees them the day after it ends", () => {
    const r = suggestUmpires([m("l", 3 * day, "league")], [{ id: "U1", name: "U1", tier: 1 }], { ...base, busy: onCarnivalDay1 });
    expect(r.suggestions).toHaveLength(1);
  });
  it("applies within one plan: a tournament match on day one blocks a league match on day two", () => {
    const r = suggestUmpires([m("t", 0, "carnival"), m("l", day, "league")], [{ id: "U1", name: "U1", tier: 1 }], base);
    expect(r.suggestions.map((s) => s.matchId)).toEqual(["t"]);
  });
});

type Row = Record<string, unknown>;
function db(fixtures: Row[], comps: Row[]) {
  return { collection: (n: string) => ({
    find: () => { const rows = n === "league_fixtures" ? fixtures : n === "season_competitions" ? comps : []; const c = { project: () => c, limit: () => c, sort: () => c, toArray: async () => rows }; return c; },
    findOne: async () => null,
  }) } as never;
}
describe("allocation check: away for the whole tournament", () => {
  it("blocks a league match on a tournament day the official has no tournament match", async () => {
    const carnival = [
      { fixtureId: "t1", seasonCompetitionId: "carnival", scheduledStart: "2026-06-06T08:00:00+10:00", umpires: [{ umpireId: "u1", umpireType: "umpire" }] },
      { fixtureId: "t9", seasonCompetitionId: "carnival", scheduledStart: "2026-06-08T10:00:00+10:00", umpires: [] },
    ];
    const { slots } = await evaluateFixtureUmpireAssignments(db(carnival, [{ seasonCompetitionId: "carnival", isTournament: true, name: "State Carnival" }, { seasonCompetitionId: "league" }]), {
      associationId: "bha", homeTeamId: "h", awayTeamId: "a", proposedUmpires: [{ umpireType: "umpire", umpireId: "u1" }],
      scheduledStart: "2026-06-07T12:00:00+10:00", fixtureId: "f-new", seasonCompetitionId: "league",
    });
    expect(slots[0].blockingIssues.map((i) => i.code)).toContain("tournament_exclusive");
    expect(slots[0].blockingIssues.find((i) => i.code === "tournament_exclusive")!.message).toMatch(/State Carnival/);
  });
});
