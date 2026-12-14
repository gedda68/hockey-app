import { describe, expect, it } from "vitest";
import { addPlayers, newPool, saveWeek, setKeeper, setStageMembers, startStage, confirmStage, type Pool, type PoolPlayer } from "@/lib/squads/rules";
import { addTeam, boardFromPicks, moveTo, parseSlot, poolOf, removeTeam, slotId, teamStatus, toPayload, whereIs } from "@/lib/squads/board";

const NOW = "2026-12-14T00:00:00Z";
const WEEK = "2026-12-14";
const mk = (n: number): PoolPlayer[] => Array.from({ length: n }, (_, i) => ({ memberId: `m${i + 1}`, name: `Player ${i + 1}`, keeper: false }));
const ok = (r: { ok: boolean; pool?: Pool; error?: string }): Pool => { if (!r.ok) throw new Error(r.error); return r.pool as Pool; };
const club = (n = 40, keepers = ["m1", "m2", "m21", "m22"]) => {
  let p = ok(newPool({ poolId: "p", scopeType: "club", scopeId: "c1", name: "Senior training", purpose: "training", season: 2027, maxSize: 40, by: "u", now: NOW }));
  p = ok(addPlayers(p, mk(n)));
  for (const k of keepers) p = ok(setKeeper(p, k, true));
  return p;
};
const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `m${from + i}`);

describe("board moves", () => {
  const b0 = addTeam({ teams: [] }, "Division 1");
  it("moves a player into a team, then to reserves, then back", () => {
    const b = moveTo(b0, "m3", slotId(0, "p"));
    if (!b.ok) throw new Error(b.error);
    expect(whereIs(b.board, "m3")).toBe("t0:p");
    const r = moveTo(b.board, "m3", slotId(0, "r"));
    if (!r.ok) throw new Error(r.error);
    expect(r.board.teams[0]).toMatchObject({ players: [], reserves: ["m3"] });
    const back = moveTo(r.board, "m3", "pool");
    if (!back.ok) throw new Error(back.error);
    expect(whereIs(back.board, "m3")).toBe("pool");
  });
  it("moves a player between teams without duplicating them", () => {
    const b = addTeam(b0, "Division 2");
    const a = moveTo(b, "m3", slotId(0, "p")); if (!a.ok) throw new Error(a.error);
    const c = moveTo(a.board, "m3", slotId(1, "p")); if (!c.ok) throw new Error(c.error);
    expect(c.board.teams.map((t) => t.players)).toEqual([[], ["m3"]]);
  });
  it("won't place an unavailable player in a team, but lets them go back", () => {
    expect(moveTo(b0, "m5", slotId(0, "p"), new Set(["m5"]))).toMatchObject({ ok: false });
    expect(moveTo(b0, "m5", "pool", new Set(["m5"]))).toMatchObject({ ok: true });
  });
  it("rejects a team or slot that doesn't exist", () => {
    expect(moveTo(b0, "m1", "t7:p").ok).toBe(false);
    expect(moveTo(b0, "m1", "nowhere").ok).toBe(false);
    expect(parseSlot("t2:r")).toEqual({ kind: "team", team: 2, part: "r" });
  });
  it("ignores a duplicate team name; removing a team returns its players to the pool", () => {
    expect(addTeam(b0, "division 1").teams).toHaveLength(1);
    const a = moveTo(b0, "m3", slotId(0, "p")); if (!a.ok) throw new Error(a.error);
    expect(whereIs(removeTeam(a.board, 0), "m3")).toBe("pool");
  });
});

describe("team status", () => {
  const isK = (id: string) => ["m1", "m2"].includes(id);
  it("is a full side at 11 with 1 keeper, and flags what is missing", () => {
    expect(teamStatus({ name: "D1", players: ids(1, 11), reserves: [] }, isK)).toMatchObject({ level: "ready", keepers: 2 });
    expect(teamStatus({ name: "D1", players: ids(3, 13), reserves: [] }, isK).notes).toEqual(["needs a goalkeeper"]);
    expect(teamStatus({ name: "D1", players: ids(1, 8), reserves: [] }, isK).notes).toEqual(["3 more needed"]);
    expect(teamStatus({ name: "D1", players: [], reserves: [] }, isK).level).toBe("empty");
  });
  it("is a problem over the limit or with 3 keepers", () => {
    expect(teamStatus({ name: "D1", players: ids(1, 19), reserves: [] }, isK).level).toBe("problem");
    expect(teamStatus({ name: "D1", players: ids(1, 12), reserves: [] }, (id) => ["m1", "m2", "m3"].includes(id)).notes).toContain("1 too many goalkeepers");
  });
  it("respects a smaller chosen limit", () => {
    expect(teamStatus({ name: "D1", players: ids(1, 14), reserves: [] }, isK, 12).notes).toContain("2 too many");
  });
});

describe("saving the week", () => {
  const teams = [{ teamName: "Division 1", memberIds: ids(1, 11), reserveIds: ["m12", "m13"] }, { teamName: "Division 2", memberIds: [...ids(21, 31)], reserveIds: [] }];
  it("keeps a draft of any layout inside the hard limits", () => {
    const p = ok(saveWeek(club(), { weekOf: WEEK, teams: [{ teamName: "Division 1", memberIds: ids(1, 5) }], name: false, now: NOW }));
    expect(p.picks[0]).toMatchObject({ status: "draft", memberIds: ids(1, 5), reserveIds: [] });
  });
  it("names two full teams with reserves, replacing the week's earlier picks", () => {
    let p = ok(saveWeek(club(), { weekOf: WEEK, teams: [{ teamName: "Old", memberIds: ids(30, 32) }], name: false, now: NOW }));
    p = ok(saveWeek(p, { weekOf: WEEK, teams, name: true, now: NOW }));
    expect(p.picks.map((k) => [k.teamName, k.status, k.reserveIds?.length])).toEqual([["Division 1", "named", 2], ["Division 2", "named", 0]]);
  });
  it("keeps other weeks' picks", () => {
    let p = ok(saveWeek(club(), { weekOf: "2026-12-07", teams, name: true, now: NOW }));
    p = ok(saveWeek(p, { weekOf: WEEK, teams, name: true, now: NOW }));
    expect(p.picks).toHaveLength(4);
  });
  it("won't name a team that isn't a full side", () => {
    const r = saveWeek(club(), { weekOf: WEEK, teams: [{ teamName: "Division 1", memberIds: ids(1, 8) }], name: true, now: NOW });
    expect(r).toMatchObject({ ok: false });
    expect((r as { error: string }).error).toContain("at least 11");
  });
  it("needs a goalkeeper to name a team, and no more than two", () => {
    expect((saveWeek(club(), { weekOf: WEEK, teams: [{ teamName: "D1", memberIds: ids(3, 13) }], name: true, now: NOW }) as { error: string }).error).toContain("goalkeeper");
    const p = club(40, ["m1", "m2", "m3"]);
    expect((saveWeek(p, { weekOf: WEEK, teams: [{ teamName: "D1", memberIds: ids(1, 11) }], name: false, now: NOW }) as { error: string }).error).toContain("at most 2 goalkeepers");
  });
  it("won't pick someone twice in a week, including as a reserve", () => {
    expect(saveWeek(club(), { weekOf: WEEK, teams: [{ teamName: "D1", memberIds: ids(1, 11) }, { teamName: "D2", memberIds: ids(21, 31), reserveIds: ["m3"] }], name: false, now: NOW })).toMatchObject({ ok: false });
  });
  it("won't name unavailable players, but a draft may hold them", () => {
    const un = new Set(["m4"]);
    expect(saveWeek(club(), { weekOf: WEEK, teams, name: true, unavailable: un, now: NOW })).toMatchObject({ ok: false });
    expect(saveWeek(club(), { weekOf: WEEK, teams, name: false, unavailable: un, now: NOW })).toMatchObject({ ok: true });
  });
  it("holds the chosen team and reserve limits", () => {
    expect(saveWeek(club(), { weekOf: WEEK, teams, maxTeam: 10, name: false, now: NOW })).toMatchObject({ ok: false });
    expect(saveWeek(club(), { weekOf: WEEK, teams, maxReserves: 1, name: false, now: NOW })).toMatchObject({ ok: false });
  });
  it("only takes people in the squad and uniquely named teams", () => {
    expect(saveWeek(club(), { weekOf: WEEK, teams: [{ teamName: "D1", memberIds: ["zzz"] }], name: false, now: NOW })).toMatchObject({ ok: false });
    expect(saveWeek(club(), { weekOf: WEEK, teams: [{ teamName: "D1", memberIds: [] }, { teamName: "d1", memberIds: [] }], name: false, now: NOW })).toMatchObject({ ok: false });
  });
  it("rebuilds the board from the saved week, dropping anyone now unavailable or out of the squad", () => {
    const p = ok(saveWeek(club(), { weekOf: WEEK, teams, name: true, now: NOW }));
    const b = boardFromPicks(p, WEEK, new Set(["m5"]));
    expect(b.teams[0].players).toHaveLength(10);
    expect(toPayload(b)[0]).toMatchObject({ teamName: "Division 1", reserveIds: ["m12", "m13"] });
    expect(poolOf(p, b, new Set(["m5"])).includes("m5")).toBe(false);
    expect(poolOf(p, b).includes("m5")).toBe(true);
  });
  it("is for training squads only", () => {
    const rep = ok(newPool({ poolId: "r", scopeType: "association", scopeId: "a", name: "U16 Girls", purpose: "rep", season: 2027, by: "u", now: NOW }));
    expect(saveWeek(rep, { weekOf: WEEK, teams: [], name: false, now: NOW })).toMatchObject({ ok: false });
  });
});

describe("rep stage membership (drag between in and cut)", () => {
  const rep = () => ok(addPlayers(ok(newPool({ poolId: "r", scopeType: "association", scopeId: "a", name: "U16 Girls State", purpose: "rep", season: 2027, by: "u", now: NOW })), mk(30)));
  it("keeps the dragged selection and can reinstate someone before confirming", () => {
    let p = ok(setStageMembers(rep(), ids(1, 20)));
    expect(p.stages[0].memberIds).toHaveLength(20);
    p = ok(setStageMembers(p, ids(1, 21)));
    expect(p.stages[0].memberIds).toContain("m21");
  });
  it("only keeps people from the earlier stage, and holds the stage limit", () => {
    let p = ok(confirmStage(ok(setStageMembers(rep(), ids(1, 20))), NOW));
    p = ok(startStage(p, { name: "Trial 2", kind: "cut", maxSize: 15 }));
    expect(setStageMembers(p, ids(1, 21))).toMatchObject({ ok: false }); // m21 was cut earlier
    expect(setStageMembers(p, ids(1, 16))).toMatchObject({ ok: false }); // over the limit of 15
    expect(setStageMembers(p, ids(1, 15))).toMatchObject({ ok: true });
  });
  it("is locked once the stage is confirmed", () => {
    const p = ok(confirmStage(ok(setStageMembers(rep(), ids(1, 20))), NOW));
    expect(setStageMembers(p, ids(1, 10))).toMatchObject({ ok: false });
  });
});
