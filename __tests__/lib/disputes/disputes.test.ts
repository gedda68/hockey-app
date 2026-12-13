import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Db } from "mongodb";

const told: { memberId: string; title: string }[] = [];
let afterCalls = 0;
vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: async (_d: unknown, memberId: string, n: { title: string }) => { told.push({ memberId, title: n.title }); } }));
vi.mock("@/lib/competitions/afterResultChange", () => ({ afterResultChange: async () => { afterCalls++; return { conflicts: [], refills: [] }; } }));

import { DISPUTE_DAYS, canDecide, canRaise, nextStatus, reasonProblem, resultEnteredAt, windowEnds } from "@/lib/disputes/rules";
import { actOnDispute, raiseDispute, listDisputes, type Actor } from "@/lib/disputes/server";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function fake(seed: Record<string, Doc[]>) {
  const data = seed;
  const match = (d: Doc, q: Doc): boolean => Object.entries(q).every(([k, v]) => {
    if (v && typeof v === "object" && "$in" in v) return (v.$in as unknown[]).includes(d[k]);
    if (v && typeof v === "object" && "$ne" in v) return d[k] !== v.$ne;
    return d[k] === v;
  });
  const col = (n: string) => {
    const rows = (data[n] ??= []);
    return {
      findOne: async (q: Doc) => rows.find((d) => match(d, q)) ?? null,
      find: (q: Doc = {}) => { const r = rows.filter((d) => match(d, q)); const c = { sort: () => c, limit: () => c, toArray: async () => r }; return c; },
      insertOne: async (d: Doc) => { rows.push({ ...d }); },
      updateOne: async (q: Doc, u: Doc) => {
        const d = rows.find((x) => match(x, q)); if (!d) return { matchedCount: 0 };
        for (const [k, v] of Object.entries(u.$set ?? {})) { if (k.includes(".")) { const [a, b] = k.split("."); d[a] = { ...(d[a] ?? {}), [b]: v }; } else d[k] = v; }
        for (const [k, v] of Object.entries(u.$push ?? {})) (d[k] ??= []).push(v);
        for (const k of Object.keys(u.$unset ?? {})) delete d[k];
        return { matchedCount: 1 };
      },
    };
  };
  return { collection: col, data } as unknown as Db & { data: Record<string, Doc[]> };
}

const NOW = new Date("2026-11-10T00:00:00Z");
const fixture = (extra: Doc = {}): Doc => ({ fixtureId: "f1", seasonCompetitionId: "sc1", homeTeamId: "t1", awayTeamId: "t2", resultStatus: "approved", resultApprovedAt: "2026-11-08T00:00:00Z", result: { homeScore: 2, awayScore: 2 }, ...extra });
const club = (role = "club-admin", clubId = "c1"): Actor => ({ userId: `u-${clubId}`, name: "Cara", role, clubId, associationId: null, memberId: `m-${clubId}` });
const comp: Actor = { userId: "u-comp", name: "Colin", role: "assoc-competition", clubId: null, associationId: "a1", memberId: "m-comp" };
let db: ReturnType<typeof fake>;
beforeEach(() => {
  told.length = 0; afterCalls = 0;
  db = fake({
    league_fixtures: [fixture()], season_competitions: [{ seasonCompetitionId: "sc1", owningAssociationId: "a1" }],
    teams: [{ teamId: "t1", clubId: "c1" }, { teamId: "t2", clubId: "c2" }],
    users: [{ userId: "u-comp", memberId: "m-comp", associationId: "a1", role: "assoc-competition", status: "active" }, { userId: "u-c1", memberId: "m-c1", clubId: "c1", role: "club-admin", status: "active" }, { userId: "u-c2", memberId: "m-c2", clubId: "c2", role: "club-admin", status: "active" }],
  });
});

describe("rules", () => {
  it("allows either club for 7 days after the result and no longer", () => {
    const f = fixture();
    expect(canRaise(club(), f, ["c1", "c2"], NOW).ok).toBe(true);
    expect(canRaise(club("club-admin", "c2"), f, ["c1", "c2"], NOW).ok).toBe(true);
    expect(canRaise(club("club-admin", "c3"), f, ["c1", "c2"], NOW).ok).toBe(false);
    expect(canRaise(club("member"), f, ["c1"], NOW).ok).toBe(false);
    expect(canRaise(club(), f, ["c1"], new Date(new Date(windowEnds(f.resultApprovedAt)).getTime() + 1000)).error).toMatch(String(DISPUTE_DAYS));
    expect(canRaise(club(), fixture({ resultStatus: "draft" }), ["c1"], NOW).ok).toBe(false);
    expect(canRaise(club(), fixture({ disputeOpen: true }), ["c1"], NOW).ok).toBe(false);
  });
  it("dates the result from approval, else submission", () => {
    expect(resultEnteredAt({ resultStatus: "submitted", resultSubmittedAt: "x" })).toBe("x");
    expect(resultEnteredAt({ resultStatus: "approved", resultApprovedAt: "a", resultSubmittedAt: "s" })).toBe("a");
    expect(resultEnteredAt({ resultStatus: "draft", resultSubmittedAt: "s" })).toBeNull();
  });
  it("needs a real reason, and only officials decide", () => {
    expect(reasonProblem("too short")).toBeTruthy();
    expect(reasonProblem("The score was 3-2 not 2-2, third goal 58th minute.")).toBeNull();
    expect(canDecide(comp, "a1")).toBe(true);
    expect(canDecide(comp, "a2")).toBe(false);
    expect(canDecide({ ...comp, associationId: "state" }, "a1", ["state"])).toBe(true);
    expect(canDecide(club(), "a1")).toBe(false);
  });
  it("moves through its states and closes for good", () => {
    expect(nextStatus("open", "request_info")).toEqual({ ok: true, status: "info_requested" });
    expect(nextStatus("info_requested", "reply")).toEqual({ ok: true, status: "open" });
    expect(nextStatus("open", "reply").ok).toBe(false);
    expect(nextStatus("upheld", "dismiss").ok).toBe(false);
  });
});

describe("workflow", () => {
  const reason = "The final score was 3-2, the third goal came in the 58th minute.";
  it("flags the match, keeps the ladder result, and tells the competition officials", async () => {
    const r = await raiseDispute(db, club(), { seasonCompetitionId: "sc1", fixtureId: "f1", reason }, NOW);
    expect(r.ok).toBe(true);
    expect(db.data.league_fixtures[0].disputeOpen).toBe(true);
    expect(db.data.league_fixtures[0].result.homeScore).toBe(2);
    expect(told.map((t) => t.memberId)).toEqual(["m-comp"]);
    const again = await raiseDispute(db, club("club-admin", "c2"), { seasonCompetitionId: "sc1", fixtureId: "f1", reason }, NOW);
    expect(again.ok).toBe(false);
  });
  it("refuses a club that did not play, a short reason, and a late dispute", async () => {
    expect((await raiseDispute(db, club("club-admin", "c3"), { seasonCompetitionId: "sc1", fixtureId: "f1", reason }, NOW)).ok).toBe(false);
    expect((await raiseDispute(db, club(), { seasonCompetitionId: "sc1", fixtureId: "f1", reason: "wrong" }, NOW)).ok).toBe(false);
    expect((await raiseDispute(db, club(), { seasonCompetitionId: "sc1", fixtureId: "f1", reason }, new Date("2026-12-01T00:00:00Z"))).ok).toBe(false);
  });
  it("upholding corrects the score, clears the flag and refreshes the ladder", async () => {
    const r = await raiseDispute(db, club(), { seasonCompetitionId: "sc1", fixtureId: "f1", reason }, NOW);
    if (!r.ok) throw new Error("setup");
    expect((await actOnDispute(db, club(), r.dispute.disputeId, "uphold", { text: "ok" })).ok).toBe(false); // a club cannot decide
    const u = await actOnDispute(db, comp, r.dispute.disputeId, "uphold", { text: "Scorer confirmed 3-2.", correctedTo: { homeScore: 3, awayScore: 2 } });
    expect(u.ok).toBe(true);
    const f = db.data.league_fixtures[0];
    expect([f.result.homeScore, f.result.awayScore, f.disputeOpen, f.disputeId]).toEqual([3, 2, false, undefined]);
    expect(afterCalls).toBe(1);
    expect(told.some((t) => t.memberId === "m-c1")).toBe(true);
    expect((await actOnDispute(db, comp, r.dispute.disputeId, "dismiss", { text: "again" })).ok).toBe(false);
  });
  it("dismissing leaves the result alone; asking a question and replying keeps it open", async () => {
    const r = await raiseDispute(db, club(), { seasonCompetitionId: "sc1", fixtureId: "f1", reason }, NOW);
    if (!r.ok) throw new Error("setup");
    const id = r.dispute.disputeId;
    expect((await actOnDispute(db, comp, id, "request_info", { text: "Who scored it?" })).ok).toBe(true);
    expect(db.data.league_fixtures[0].disputeOpen).toBe(true);
    expect((await actOnDispute(db, club(), id, "reply", { text: "Player 9, 58th minute." })).ok).toBe(true);
    expect((await actOnDispute(db, comp, id, "dismiss", { text: "Match sheet shows 2-2." })).ok).toBe(true);
    expect(db.data.league_fixtures[0].result.homeScore).toBe(2);
    expect(db.data.league_fixtures[0].disputeOpen).toBe(false);
    expect(afterCalls).toBe(0);
  });
  it("the raising club can withdraw, and lists are scoped", async () => {
    const r = await raiseDispute(db, club(), { seasonCompetitionId: "sc1", fixtureId: "f1", reason }, NOW);
    if (!r.ok) throw new Error("setup");
    expect((await actOnDispute(db, club("club-admin", "c2"), r.dispute.disputeId, "withdraw")).ok).toBe(false);
    expect((await listDisputes(db, club("club-admin", "c2"))).length).toBe(0);
    expect((await listDisputes(db, comp)).length).toBe(1);
    expect((await actOnDispute(db, club(), r.dispute.disputeId, "withdraw")).ok).toBe(true);
    expect(db.data.league_fixtures[0].disputeOpen).toBe(false);
  });
});
