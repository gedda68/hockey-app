import { describe, it, expect } from "vitest";
import { automaticFlags, canClose, canConfirmDecision, rolesFor, validateDecision, validateFlagResolution, validateInvestigator, validateLodge, validatePanel, validateTriage, view, type Case } from "@/lib/integrity/rules";

const base = (o: Partial<Case> = {}): Case => ({
  caseId: "c1", ref: "IC-2026-000001", level: "club", clubId: "club1", associationId: "as1", channel: "member", complainantId: "m-comp", category: "conduct",
  summary: "Abuse at match", description: "A long description of what happened at the match.", respondentId: "m-resp", status: "lodged", flags: [], timeline: [],
  createdAt: "t", updatedAt: "t", ...o,
});
const actor = (o: Record<string, unknown> = {}) => ({ userId: "u1", memberId: "m1", role: "member", clubId: null, associationId: null, ...o }) as Parameters<typeof rolesFor>[1];

describe("lodging", () => {
  it("needs a category, a summary and a description", () => {
    expect(validateLodge({ category: "conduct", summary: "Short sum", description: "A long enough description of events." })).toEqual([]);
    expect(validateLodge({}).length).toBe(3);
    expect(validateLodge({ category: "nope", summary: "Short sum", description: "A long enough description of events." })[0]).toMatch(/what the concern/);
  });
  it("child safety and integrity matters raise referral flags by themselves", () => {
    expect(automaticFlags("child_safety")).toEqual(["child_safety"]);
    expect(automaticFlags("competition_integrity")).toEqual(["sport_integrity"]);
    expect(automaticFlags("conduct")).toEqual([]);
  });
});

describe("who is on the case", () => {
  it("the club admin of the case's club manages it, another club's does not", () => {
    expect(rolesFor(base(), actor({ role: "club-admin", clubId: "club1" }))).toEqual(["manager"]);
    expect(rolesFor(base(), actor({ role: "club-admin", clubId: "club2" }))).toEqual([]);
    expect(rolesFor(base({ level: "association" }), actor({ role: "club-admin", clubId: "club1" }))).toEqual([]);
    expect(rolesFor(base({ level: "association" }), actor({ role: "association-admin", associationId: "as1" }))).toEqual(["manager"]);
  });
  it("a party is never a manager, even with the role", () => {
    expect(rolesFor(base(), actor({ role: "club-admin", clubId: "club1", memberId: "m-comp" }))).toEqual(["complainant"]);
  });
  it("respondents only come onto the case once told", () => {
    expect(rolesFor(base(), actor({ memberId: "m-resp" }))).toEqual([]);
    expect(rolesFor(base({ respondentNotifiedAt: "x" }), actor({ memberId: "m-resp" }))).toEqual(["respondent"]);
  });
  it("investigators and panel members", () => {
    expect(rolesFor(base({ investigatorId: "m1" }), actor())).toEqual(["investigator"]);
    expect(rolesFor(base({ panel: ["m1", "a", "b"] }), actor())).toEqual(["panel"]);
  });
});

describe("what each person sees", () => {
  const c = base({ respondentNotifiedAt: "x", findings: { text: "secret findings", at: "t", by: "i" }, timeline: [{ at: "t", by: "x", kind: "note", note: "internal" }], decision: { outcome: "upheld", reasons: "internal reasons", sanctions: [{ kind: "warning", note: "w" }], proposedBy: "a", proposedAt: "t", confirmedBy: "b", confirmedAt: "t" } });
  it("managers see everything", () => { expect(view(c, ["manager"])).toMatchObject({ findings: { text: "secret findings" } }); });
  it("the complainant sees status and the outcome, never findings, notes or reasons", () => {
    const v = JSON.stringify(view(c, ["complainant"]));
    expect(v).toContain("upheld"); expect(v).not.toContain("secret findings"); expect(v).not.toContain("internal");
    expect(v).not.toContain("m-resp");
  });
  it("the respondent sees the allegation but not who raised it unless shared", () => {
    const v = view(c, ["respondent"]) as Record<string, unknown>;
    expect(v.description).toBeTruthy(); expect(JSON.stringify(v)).not.toContain("m-comp"); expect(v.complainantKnown).toBe(false);
  });
  it("an unconfirmed decision is not shown to parties", () => {
    const d = base({ decision: { outcome: "upheld", reasons: "x".repeat(40), sanctions: [], proposedBy: "a", proposedAt: "t" } });
    expect((view(d, ["complainant"]) as Record<string, unknown>).outcome).toBeUndefined();
  });
});

describe("appointments", () => {
  const c = base({ investigatorId: "inv" });
  it("investigator is uninvolved", () => {
    expect(validateInvestigator(c, "m-comp", ["mgr"])).toMatch(/party/);
    expect(validateInvestigator(c, "mgr", ["mgr"])).toMatch(/case manager/);
    expect(validateInvestigator(c, "other", ["mgr"])).toBeNull();
  });
  it("panel: three or more, odd, uninvolved, chair among them", () => {
    expect(validatePanel(c, ["a", "b"], "a", [])).toMatch(/at least 3/);
    expect(validatePanel(c, ["a", "b", "c", "d"], "a", [])).toMatch(/odd/);
    expect(validatePanel(c, ["a", "b", "c"], "z", [])).toMatch(/chair/);
    expect(validatePanel(c, ["a", "b", "inv"], "a", [])).toMatch(/investigator/);
    expect(validatePanel(c, ["a", "b", "m-resp"], "a", [])).toMatch(/Parties/);
    expect(validatePanel(c, ["a", "b", "mgr"], "a", ["mgr"])).toMatch(/case manager/);
    expect(validatePanel(c, ["a", "b", "c"], "a", ["mgr"])).toBeNull();
  });
});

describe("decisions", () => {
  it("need reasons and sensible sanctions", () => {
    expect(validateDecision({ outcome: "upheld", reasons: "short" })).toMatch(/reasons/);
    expect(validateDecision({ outcome: "not_upheld", reasons: "r".repeat(40), sanctions: [{ kind: "warning", note: "warn" }] })).toMatch(/isn't upheld/);
    expect(validateDecision({ outcome: "upheld", reasons: "r".repeat(40), sanctions: [{ kind: "suspension", appliesTo: ["playing"], from: "2026-01-01", to: "2025-01-01" }] })).toMatch(/before it starts/);
    expect(validateDecision({ outcome: "upheld", reasons: "r".repeat(40), sanctions: [{ kind: "suspension", appliesTo: ["playing"], from: "2026-01-01", to: "2026-03-01" }] })).toBeNull();
  });
  it("four-eyes: a different panel member confirms", () => {
    const c = base({ panel: ["a", "b", "c"], decision: { outcome: "upheld", reasons: "r".repeat(40), sanctions: [], proposedBy: "a", proposedAt: "t" } });
    expect(canConfirmDecision(c, ["a"])).toMatch(/different/);
    expect(canConfirmDecision(c, ["z"])).toMatch(/Only a panel member/);
    expect(canConfirmDecision(c, ["b"])).toBeNull();
  });
});

describe("referral flags and closing", () => {
  it("a mandatory referral must be recorded before closing", () => {
    const c = base({ flags: [{ kind: "child_safety", raisedAt: "t", raisedBy: "system" }] });
    expect(canClose(c)).toMatch(/Child protection/);
    expect(canClose({ ...c, flags: [{ ...c.flags[0], resolution: { type: "referred", to: "WWC", at: "t", by: "u" } }] })).toBeNull();
  });
  it("resolution needs a destination or a reason", () => {
    expect(validateFlagResolution({ type: "referred" })).toMatch(/who/);
    expect(validateFlagResolution({ type: "not_required", note: "short" })).toMatch(/why/);
    expect(validateFlagResolution({ type: "not_required", note: "Not a matter that falls under that body" })).toBeNull();
  });
  it("can't close while a hearing is undecided or a decision unconfirmed", () => {
    expect(canClose(base({ status: "hearing" }))).toMatch(/hasn't decided/);
    expect(canClose(base({ status: "decided", decision: { outcome: "upheld", reasons: "r".repeat(40), sanctions: [], proposedBy: "a", proposedAt: "t" } }))).toMatch(/second panel member/);
  });
  it("triage needs a reason", () => { expect(validateTriage({ outcome: "dismiss", note: "x" })).toMatch(/why/); expect(validateTriage({ outcome: "investigate", note: "a proper reason for this" })).toBeNull(); });
});
