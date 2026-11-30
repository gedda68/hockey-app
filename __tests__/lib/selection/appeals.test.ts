import { describe, it, expect } from "vitest";
import { appealProblem, deadline, reviewerProblem, validateDecision, validateLodge } from "@/lib/selection/appeals";

const NOW = new Date("2026-12-10T00:00:00Z");
const win = { status: "published", publishedAt: "2026-12-05T00:00:00Z" };
const nom = { nominationId: "n", status: "accepted", squadOrder: null };

describe("appealProblem", () => {
  it("allows an unselected nominee inside the period", () => { expect(appealProblem(win, nom, [], NOW)).toBeNull(); });
  it("not before publication", () => { expect(appealProblem({ ...win, status: "ratified" }, nom, [], NOW)).toMatch(/published/); });
  it("not after 14 days", () => { expect(appealProblem(win, nom, [], new Date("2026-12-20T00:00:00Z"))).toMatch(/ended/); expect(deadline(win.publishedAt)).toBe("2026-12-19T00:00:00.000Z"); });
  it("not for someone selected, or a second time, but again after a withdrawal", () => {
    expect(appealProblem(win, { ...nom, squadOrder: 3 }, [], NOW)).toMatch(/selected/);
    expect(appealProblem(win, nom, [{ status: "lodged" }], NOW)).toMatch(/already/);
    expect(appealProblem(win, nom, [{ status: "withdrawn" }], NOW)).toBeNull();
    expect(appealProblem(win, { ...nom, status: "pending" }, [], NOW)).toMatch(/considered/);
  });
});

describe("validateLodge / validateDecision", () => {
  it("needs a ground and a real statement", () => {
    expect(validateLodge({}).length).toBe(2);
    expect(validateLodge({ ground: "process_error", statement: "x".repeat(50) })).toEqual([]);
  });
  it("upholding needs reasons and a next step", () => {
    expect(validateDecision({ outcome: "dismissed", reason: "x".repeat(30) })).toEqual([]);
    expect(validateDecision({ outcome: "upheld", reason: "x".repeat(30) })).toHaveLength(1);
    expect(validateDecision({ outcome: "maybe", reason: "short" })).toHaveLength(2);
  });
});

describe("reviewerProblem", () => {
  const a = { memberId: "kid", lodgedBy: "u-parent" };
  const inv = { panelMemberIds: ["p1"], finalisedBy: "u-chair", ratifiedBy: "u-rat", conflicted: false };
  it("allows someone uninvolved", () => { expect(reviewerProblem({ userId: "u-x", memberId: "m-x" }, a, inv)).toBeNull(); });
  it("refuses the appellant, panel, finaliser, ratifier and the conflicted", () => {
    expect(reviewerProblem({ userId: "u-parent" }, a, inv)).toMatch(/own/);
    expect(reviewerProblem({ userId: "u", memberId: "kid" }, a, inv)).toMatch(/own/);
    expect(reviewerProblem({ userId: "u", memberId: "p1" }, a, inv)).toMatch(/panel/);
    expect(reviewerProblem({ userId: "u-chair" }, a, inv)).toMatch(/finalised/);
    expect(reviewerProblem({ userId: "u-rat" }, a, inv)).toMatch(/ratified/);
    expect(reviewerProblem({ userId: "u-x" }, a, { ...inv, conflicted: true })).toMatch(/conflict/);
  });
});

import { feedbackWriteProblem, settingsOf, validateFeedback, visibleToPlayer } from "@/lib/selection/feedback";
describe("chair's switches", () => {
  it("appeals default on, feedback default off", () => {
    expect(settingsOf(null)).toEqual({ appealsEnabled: true, feedbackEnabled: false });
    expect(settingsOf({ appealsEnabled: false, feedbackEnabled: true })).toEqual({ appealsEnabled: false, feedbackEnabled: true });
  });
  it("an appeal can't be lodged when the chair has switched appeals off", () => {
    expect(appealProblem(win, nom, [], NOW, false)).toMatch(/chair/);
    expect(appealProblem(win, nom, [], NOW, true)).toBeNull();
  });
  it("feedback is written only when on, after finalising, for unselected players", () => {
    const on = { appealsEnabled: true, feedbackEnabled: true };
    expect(feedbackWriteProblem({ ...on, feedbackEnabled: false }, { status: "published" }, nom)).toMatch(/switched/);
    expect(feedbackWriteProblem(on, { status: "closed" }, nom)).toMatch(/finalised/);
    expect(feedbackWriteProblem(on, { status: "published" }, { status: "accepted", squadOrder: 2 })).toMatch(/selected/);
    expect(feedbackWriteProblem(on, { status: "finalised" }, nom)).toBeNull();
  });
  it("players see feedback only once published and switched on", () => {
    expect(visibleToPlayer({ appealsEnabled: true, feedbackEnabled: true }, { status: "ratified" })).toBe(false);
    expect(visibleToPlayer({ appealsEnabled: true, feedbackEnabled: true }, { status: "published" })).toBe(true);
    expect(visibleToPlayer({ appealsEnabled: true, feedbackEnabled: false }, { status: "published" })).toBe(false);
  });
  it("feedback needs real content", () => {
    expect(validateFeedback("too short")).toMatch(/at least/);
    expect(validateFeedback("x".repeat(30))).toBeNull();
  });
});
