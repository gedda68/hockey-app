import { describe, it, expect } from "vitest";
import { conflictReasons, personFrom, type Person } from "@/lib/selection/conflict";
import { validatePanel, summarise, squadProblems, mayRatify, validScore } from "@/lib/selection/panel";

const p = (o: Partial<Person>): Person => ({ memberId: "a", relatedIds: [], guardianIds: [], ...o });

describe("conflictReasons", () => {
  it("flags own child, parent, relative, household and self", () => {
    expect(conflictReasons(p({ memberId: "dad" }), p({ memberId: "kid", guardianIds: ["dad"] }), { clubMates: false })).toContain("your child");
    expect(conflictReasons(p({ memberId: "kid", guardianIds: ["dad"] }), p({ memberId: "dad" }), { clubMates: false })).toContain("your parent or guardian");
    expect(conflictReasons(p({ memberId: "a", relatedIds: ["b"] }), p({ memberId: "b" }), { clubMates: false })).toContain("a listed relative");
    expect(conflictReasons(p({ memberId: "a", familyId: "f" }), p({ memberId: "b", familyId: "f" }), { clubMates: false })).toContain("same household");
    expect(conflictReasons(p({ memberId: "a" }), p({ memberId: "a" }), { clubMates: false })).toContain("this is you");
  });
  it("club-mates only matter for panel work", () => {
    const a = p({ memberId: "a", clubId: "c" }), b = p({ memberId: "b", clubId: "c" });
    expect(conflictReasons(a, b, { clubMates: false })).toEqual([]);
    expect(conflictReasons(a, b, { clubMates: true })).toEqual(["same club"]);
  });
  it("includes declared conflicts", () => {
    expect(conflictReasons(p({ memberId: "a" }), p({ memberId: "b" }), { clubMates: true, declared: true })).toEqual(["you declared a conflict"]);
  });
  it("reads relatives from a member document", () => {
    const per = personFrom({ memberId: "m", clubId: "c", personalInfo: { relatedMembers: [{ memberId: "x" }] } }, ["g"]);
    expect(per).toMatchObject({ memberId: "m", clubId: "c", relatedIds: ["x"], guardianIds: ["g"] });
  });
});

describe("panel rules", () => {
  const m = (id: string, role: "chair" | "member" = "member") => ({ memberId: id, role });
  it("needs three members, one chair and a sensible quorum", () => {
    expect(validatePanel([m("a", "chair"), m("b"), m("c")], 2)).toEqual([]);
    expect(validatePanel([m("a", "chair"), m("b")], 2)[0]).toMatch(/at least 3/);
    expect(validatePanel([m("a"), m("b"), m("c")], 2)).toContain("Choose exactly one chair");
    expect(validatePanel([m("a", "chair"), m("b"), m("c")], 5).join()).toMatch(/Quorum/);
    expect(validatePanel([m("a", "chair"), m("a"), m("c")], 2)).toContain("A member is listed twice");
  });
  it("scores are whole numbers 1 to 10", () => {
    expect([validScore(1), validScore(10), validScore(0), validScore(5.5), validScore("5")]).toEqual([true, true, false, false, false]);
  });
  it("ignores scores from conflicted panel members", () => {
    const scores = [{ nominationId: "n1", panelMemberId: "a", score: 10 }, { nominationId: "n1", panelMemberId: "b", score: 6 }, { nominationId: "n1", panelMemberId: "c", score: 8 }];
    const s = summarise(["n1"], scores, new Set(["a:n1"]), 2);
    expect(s[0]).toEqual({ nominationId: "n1", scorers: 2, average: 7, quorumMet: true });
    expect(summarise(["n1"], scores, new Set(["a:n1", "b:n1"]), 2)[0].quorumMet).toBe(false);
  });
  it("blocks a squad that is unscored, unaccepted or duplicated", () => {
    const sums = [{ nominationId: "n1", scorers: 3, average: 7, quorumMet: true }, { nominationId: "n2", scorers: 1, average: 5, quorumMet: false }];
    expect(squadProblems([{ nominationId: "n1", order: 1 }], sums, new Set(["n1"]))).toEqual([]);
    expect(squadProblems([{ nominationId: "n2", order: 1 }], sums, new Set(["n2"])).join()).toMatch(/quorum/);
    expect(squadProblems([{ nominationId: "n1", order: 1 }], sums, new Set()).join()).toMatch(/not accepted/);
    expect(squadProblems([], sums, new Set())).toEqual(["Pick at least one player"]);
  });
  it("the chair who finalised can't ratify", () => {
    const chair = { memberId: "c1", role: "chair" as const };
    expect(mayRatify("u1", "c1", "u9", chair)).toBe(false);
    expect(mayRatify("u9", undefined, "u9", chair)).toBe(false);
    expect(mayRatify("u2", "m2", "u9", chair)).toBe(true);
  });
});
