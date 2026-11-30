import { describe, it, expect } from "vitest";
import { finalsPlan } from "@/lib/draw/finals";
import { finalsFixtureDocs, isPlaceholder, parseSlotId, proposeFills, slotId, teamLabel, winnerLoser } from "@/lib/draw/finalsFill";

const LADDER = ["A", "B", "C", "D", "E", "F"];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type F = Record<string, any>;
const docs = (teams = 8): F[] => finalsFixtureDocs({ seasonCompetitionId: "sc", competitionId: "c", owningAssociationId: "as" }, finalsPlan(teams).games, 20, [], "u");
const played = (f: Record<string, unknown>, h: number, a: number) => ({ ...f, status: "completed", result: { resultType: "normal", homeScore: h, awayScore: a } });

describe("placeholders", () => {
  it("round-trip and read in words", () => {
    expect(slotId({ kind: "pos", pos: 2 })).toBe("slot:pos:2");
    expect(parseSlotId("slot:winner:3")).toEqual({ kind: "winner", game: 3 });
    expect(parseSlotId("team-1")).toBeNull();
    expect(isPlaceholder("slot:pos:1")).toBe(true);
    expect(teamLabel("slot:loser:1", () => undefined)).toBe("Loser of game 1");
    expect(teamLabel("team-1", (x) => (x === "team-1" ? "Redcliffe" : undefined))).toBe("Redcliffe");
  });
  it("creates every game up front on rounds after the regular season", () => {
    const d = docs(8);
    expect(d).toHaveLength(4);
    expect(d[0]).toMatchObject({ matchLevel: "finals", homeTeamId: "slot:pos:1", awayTeamId: "slot:pos:2", round: 21 });
    expect(d[3]).toMatchObject({ homeTeamId: "slot:winner:1", awayTeamId: "slot:winner:3", round: 23 });
  });
});

describe("winnerLoser", () => {
  const base = { homeTeamId: "A", awayTeamId: "B", status: "completed", result: { resultType: "normal", homeScore: 2, awayScore: 1 } };
  it("reads scores, shootouts and forfeits", () => {
    expect(winnerLoser(base, false)).toEqual({ winner: "A", loser: "B" });
    expect(winnerLoser({ ...base, result: { resultType: "normal", homeScore: 1, awayScore: 1, shootoutHomeScore: 2, shootoutAwayScore: 4 } }, false)).toEqual({ winner: "B", loser: "A" });
    expect(winnerLoser({ ...base, result: { resultType: "normal", homeScore: 1, awayScore: 1 } }, false)).toBeNull();
    expect(winnerLoser({ ...base, result: { resultType: "forfeit", forfeitingTeamId: "A" } }, false)).toEqual({ winner: "B", loser: "A" });
    expect(winnerLoser({ ...base, result: { resultType: "abandoned" } }, false)).toBeNull();
  });
  it("waits for approval when the competition needs it", () => {
    expect(winnerLoser(base, true)).toBeNull();
    expect(winnerLoser({ ...base, resultStatus: "approved" }, true)).toEqual({ winner: "A", loser: "B" });
  });
  it("ignores games with placeholder teams", () => { expect(winnerLoser({ ...base, homeTeamId: "slot:pos:1" }, false)).toBeNull(); });
});

describe("proposeFills", () => {
  it("fills ladder positions only once the regular season is finished", () => {
    expect(proposeFills(docs(8), LADDER, false, false).proposals).toHaveLength(0);
    expect(proposeFills(docs(8), LADDER, false, false).waitingFor).toMatch(/regular season/);
    const p = proposeFills(docs(8), LADDER, true, false).proposals;
    expect(p.filter((x) => x.game <= 2).map((x) => `${x.game}${x.side}:${x.to}`).sort()).toEqual(["1away:B", "1home:A", "2away:D", "2home:C"]);
    expect(p.some((x) => x.game === 3)).toBe(false); // week 2 still waits on results
  });
  it("fills the next games from results, winner and loser", () => {
    let f: F[] = docs(8);
    f = proposeFills(f, LADDER, true, false).proposals.reduce((acc, p) => acc.map((x) => (x.fixtureId === p.fixtureId ? { ...x, [p.side === "home" ? "homeTeamId" : "awayTeamId"]: p.to } : x)), f);
    f = f.map((x) => (x.finals.game === 1 ? played(x, 3, 1) : x.finals.game === 2 ? played(x, 0, 2) : x));
    const next = proposeFills(f, LADDER, true, false);
    const g3 = next.proposals.filter((p) => p.game === 3);
    expect(g3.map((p) => `${p.side}:${p.to}`).sort()).toEqual(["away:D", "home:B"]); // loser of 1 (B) v winner of 2 (D)
    expect(next.proposals.find((p) => p.game === 4 && p.side === "home")?.to).toBe("A"); // winner of game 1
  });
  it("never changes a game already played and flags it when a corrected result disagrees", () => {
    let f: F[] = docs(8);
    f = proposeFills(f, LADDER, true, false).proposals.reduce((acc, p) => acc.map((x) => (x.fixtureId === p.fixtureId ? { ...x, [p.side === "home" ? "homeTeamId" : "awayTeamId"]: p.to } : x)), f);
    f = f.map((x) => (x.finals.game === 1 ? played(x, 3, 1) : x.finals.game === 2 ? played(x, 0, 2) : x));
    f = proposeFills(f, LADDER, true, false).proposals.reduce((acc, p) => acc.map((x) => (x.fixtureId === p.fixtureId ? { ...x, [p.side === "home" ? "homeTeamId" : "awayTeamId"]: p.to } : x)), f);
    f = f.map((x) => (x.finals.game === 3 ? played(x, 1, 0) : x));
    f = f.map((x) => (x.finals.game === 1 ? played(x, 0, 5) : x)); // game 1 result corrected: B won, not A
    const r = proposeFills(f, LADDER, true, false);
    expect(r.blocked.length).toBeGreaterThan(0);
    expect(r.blocked[0].message).toMatch(/corrected/);
    expect(r.proposals.some((p) => p.game === 3)).toBe(false);
  });
});

describe("a drawn final", () => {
  const drawn = (tiebreak?: "ladder" | "shootout") => ({ homeTeamId: "C", awayTeamId: "A", status: "completed", finals: { tiebreak }, result: { resultType: "normal", homeScore: 1, awayScore: 1 } });
  it("goes to the better ladder position when settled by ladder", () => {
    expect(winnerLoser(drawn("ladder"), false, LADDER)).toEqual({ winner: "A", loser: "C" });
    expect(winnerLoser(drawn("ladder"), false, [])).toBeNull();
  });
  it("waits for a shootout otherwise", () => {
    expect(winnerLoser(drawn("shootout"), false, LADDER)).toBeNull();
    expect(winnerLoser({ ...drawn("shootout"), result: { resultType: "normal", homeScore: 1, awayScore: 1, shootoutHomeScore: 4, shootoutAwayScore: 3 } }, false, LADDER)).toEqual({ winner: "C", loser: "A" });
  });
  it("new finals carry the rule", () => {
    const d = finalsFixtureDocs({ seasonCompetitionId: "sc", competitionId: "c", owningAssociationId: "as" }, finalsPlan(8).games, 20, [], "u", undefined, { tiebreak: "ladder", discipline: "indoor" });
    expect(d[0].finals).toMatchObject({ tiebreak: "ladder", discipline: "indoor" });
  });
});
