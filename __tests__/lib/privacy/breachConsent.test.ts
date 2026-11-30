import { describe, it, expect } from "vitest";
import { applyAction, clockFor, deadlines, suggestedRisk, validateNew, type Incident } from "@/lib/privacy/breach";
import { activePurposes, ageOn, consentAge, mayUse, needsGuardianConsent, validateGrant, withdraw, type Consent } from "@/lib/privacy/consent";
import { applyAction as reqAction, type Req } from "@/lib/privacy/rules";

const AWARE = "2026-12-01T00:00:00.000Z";
const inc = (o: Partial<Incident> = {}): Incident => ({
  incidentId: "inc-1", title: "Email to wrong list", description: "A team list went to the whole club by mistake", kinds: ["unauthorised_disclosure"], dataTypes: ["contact"], jurisdictions: ["AU"],
  becameAwareAt: AWARE, reportedBy: "u-rep", status: "reported", steps: [], createdAt: AWARE, updatedAt: AWARE, ...o,
});
const officer = (userId = "u-a", role = "association-admin") => ({ userId, role, name: "A" });
const assess = { outcome: "notify", seriousHarmLikely: true, risk: "high_risk", reasons: "Medical details of juniors were exposed" };

describe("deadlines", () => {
  it("gives Australia 30 days to assess", () => {
    const d = deadlines(inc());
    expect(d.map((x) => x.key)).toEqual(["assess"]);
    expect(d[0].dueAt).toBe("2026-12-31T00:00:00.000Z");
  });
  it("starts the 72-hour clock at awareness for UK/EU members, before any assessment", () => {
    const d = deadlines(inc({ jurisdictions: ["AU", "UK"] }));
    expect(d.find((x) => x.key === "gdpr72")!.dueAt).toBe("2026-12-04T00:00:00.000Z");
  });
  it("drops the 72-hour clock when assessed as no risk", () => {
    const d = deadlines(inc({ jurisdictions: ["UK"], assessment: { seriousHarmLikely: false, risk: "none", reasons: "x".repeat(20), by: "u", at: AWARE, outcome: "no_notification" } }));
    expect(d.find((x) => x.key === "gdpr72")).toBeUndefined();
  });
  it("asks for the regulator and, for serious harm, the people affected, as soon as practicable", () => {
    const d = deadlines(inc({ assessment: { seriousHarmLikely: true, risk: "high_risk", reasons: "x".repeat(20), by: "u", at: AWARE, outcome: "notify" } }));
    expect(d.map((x) => x.key)).toEqual(["assess", "regulator", "individuals"]);
  });
  it("reports overdue, due soon and done", () => {
    const [d] = deadlines(inc({ jurisdictions: ["EU"] }));
    const g = deadlines(inc({ jurisdictions: ["EU"] })).find((x) => x.key === "gdpr72")!;
    expect(clockFor(g, new Date("2026-12-02")).state).toBe("on_track");
    expect(clockFor(g, new Date("2026-12-03T06:00:00Z")).state).toBe("due_soon");
    expect(clockFor(g, new Date("2026-12-05")).state).toBe("overdue");
    expect(clockFor({ ...g, done: true }).state).toBe("done");
    expect(d.key).toBe("assess");
  });
});

describe("validateNew", () => {
  it("needs the basics", () => { expect(validateNew({}).length).toBeGreaterThan(3); });
  it("accepts a good report and refuses a future awareness date", () => {
    const ok = { title: "t", description: "x".repeat(25), kinds: ["loss"], jurisdictions: ["AU"], becameAwareAt: AWARE };
    expect(validateNew(ok, new Date("2026-12-02"))).toEqual([]);
    expect(validateNew({ ...ok, becameAwareAt: "2027-01-01T00:00:00Z" }, new Date("2026-12-02")).join()).toMatch(/future/);
  });
});

describe("suggestedRisk", () => {
  it("is high for health, children or financial data", () => {
    expect(suggestedRisk({ dataTypes: ["health"], kinds: ["loss"], affectedCount: 1 }).risk).toBe("high_risk");
    expect(suggestedRisk({ dataTypes: ["contact"], kinds: ["unauthorised_disclosure"] }).risk).toBe("risk");
    expect(suggestedRisk({ dataTypes: ["contact"], kinds: ["loss"] }).risk).toBe("none");
  });
});

describe("assessment and review", () => {
  it("must be reported if serious harm is likely, and can't be waved through", () => {
    expect(applyAction(inc(), "assess", officer(), { ...assess, outcome: "no_notification" }).ok).toBe(false);
  });
  it("only association or platform administrators manage a breach", () => {
    expect(applyAction(inc(), "assess", officer("u", "club-admin"), assess).ok).toBe(false);
  });
  it("notify goes straight on; no-notification waits for a second administrator", () => {
    const n = applyAction(inc(), "assess", officer(), assess);
    expect(n.ok && n.patch.status === "assessed_notify").toBe(true);
    const nn = applyAction(inc(), "assess", officer("u-a"), { outcome: "no_notification", seriousHarmLikely: false, risk: "none", reasons: "Only names, sent to club members who already know them" });
    expect(nn.ok && nn.patch.status === "awaiting_review").toBe(true);
    if (!nn.ok) return;
    const waiting = inc({ status: "awaiting_review", assessment: nn.patch.assessment });
    expect(applyAction(waiting, "review", officer("u-a"), { decision: "agree", note: "Agree: low risk and contained" }).ok).toBe(false);
    const agreed = applyAction(waiting, "review", officer("u-b"), { decision: "agree", note: "Agree: low risk and contained" });
    expect(agreed.ok && agreed.patch.status === "closed_no_notification").toBe(true);
    const disagreed = applyAction(waiting, "review", officer("u-b"), { decision: "disagree", note: "Names plus club roles is enough to cause harm" });
    expect(disagreed.ok && disagreed.patch.status === "reported").toBe(true);
  });
});

describe("notification and close", () => {
  const notify = inc({ status: "assessed_notify", assessment: { seriousHarmLikely: true, risk: "high_risk", reasons: "x".repeat(20), by: "u", at: AWARE, outcome: "notify" } });
  it("records the regulator and the people told", () => {
    expect(applyAction(inc(), "record_regulator", officer(), { authority: "OAIC" }).ok).toBe(false);
    const r = applyAction(notify, "record_regulator", officer(), { authority: "OAIC", reference: "ABC1" });
    expect(r.ok && r.patch.regulator?.authority === "OAIC").toBe(true);
    expect(applyAction(notify, "record_individuals", officer(), { method: "email", count: 12 }).ok).toBe(true);
    expect(applyAction(notify, "record_individuals", officer(), { method: "", count: 12 }).ok).toBe(false);
  });
  it("closes only when every notification is done and lessons are recorded", () => {
    expect(applyAction(notify, "close", officer(), { lessons: "Add a send check before club emails" }).ok).toBe(false);
    const done = { ...notify, regulator: { authority: "OAIC", at: AWARE, by: "u" }, individuals: { at: AWARE, method: "email", count: 3, by: "u" } };
    expect(applyAction(done, "close", officer(), { lessons: "short" }).ok).toBe(false);
    const c = applyAction(done, "close", officer(), { lessons: "Add a send check before club emails" });
    expect(c.ok && c.patch.status === "closed").toBe(true);
  });
  it("a closed incident can't change", () => {
    expect(applyAction(inc({ status: "closed" }), "contain", officer(), { note: "x".repeat(25) }).ok).toBe(false);
  });
});

describe("consent age", () => {
  it("uses the country's age and the strictest when unknown", () => {
    expect(consentAge("Australia")).toBe(15);
    expect(consentAge("AU")).toBe(15);
    expect(consentAge("UK")).toBe(13);
    expect(consentAge("DE")).toBe(16);
    expect(consentAge("Atlantis")).toBe(16);
    expect(consentAge("")).toBe(15);
  });
  it("works out age and who needs a guardian", () => {
    expect(ageOn("2012-06-15", new Date("2026-06-14"))).toBe(13);
    expect(ageOn("2012-06-15", new Date("2026-06-15"))).toBe(14);
    expect(needsGuardianConsent("2013-01-01", "AU", new Date("2026-12-01"))).toBe(true);
    expect(needsGuardianConsent("2010-01-01", "AU", new Date("2026-12-01"))).toBe(false);
    expect(needsGuardianConsent("2011-06-01", "DE", new Date("2026-12-01"))).toBe(true);
    expect(needsGuardianConsent(undefined, "AU")).toBe(false);
  });
});

describe("consent records", () => {
  const c = (o: Partial<Consent> = {}): Consent => ({ consentId: "c1", memberId: "kid", guardianMemberId: "mum", relationship: "parent", purposes: ["membership", "marketing"], grantedAt: "2026-01-01T00:00:00Z", method: "portal", recordedBy: "mum", version: 1, ...o });
  it("validates a grant", () => {
    expect(validateGrant({ purposes: ["membership"] }, { childId: "kid", guardianId: "mum" })).toEqual([]);
    expect(validateGrant({ purposes: ["membership"] }, { childId: "kid", guardianId: "kid" })).toHaveLength(1);
    expect(validateGrant({ purposes: ["nope"] }, { childId: "kid", guardianId: "mum" })).toContain("Unknown purpose");
    expect(validateGrant({ purposes: ["membership"], method: "paper_form" }, { childId: "kid", guardianId: "mum" })).toHaveLength(1);
  });
  it("lets a child's purposes through only with consent, and adults always", () => {
    expect(mayUse("marketing", false, [])).toBe(true);
    expect(mayUse("marketing", true, [])).toBe(false);
    expect(mayUse("marketing", true, [c()])).toBe(true);
    expect(mayUse("photos_media", true, [c()])).toBe(false);
  });
  it("withdrawing some or all purposes takes effect", () => {
    expect([...activePurposes([withdraw(c(), ["marketing"], "mum")])]).toEqual(["membership"]);
    expect(activePurposes([withdraw(c(), undefined, "mum")]).size).toBe(0);
  });
  it("a later grant restores a withdrawn purpose", () => {
    const w = withdraw(c(), ["marketing"], "mum");
    const again = c({ consentId: "c2", purposes: ["marketing"], grantedAt: "2026-06-01T00:00:00Z" });
    expect(activePurposes([w, again]).has("marketing")).toBe(true);
  });
});

describe("lift restriction", () => {
  const r = (o: Partial<Req> = {}): Req => ({ requestId: "pr", type: "restriction", status: "completed", subjectMemberId: "m1", requesterRelation: "self", channel: "portal", receivedAt: AWARE, dueAt: AWARE, steps: [], createdAt: AWARE, updatedAt: AWARE, ...o });
  it("the person can lift it, an administrator needs a reason, and only once", () => {
    expect(reqAction(r(), "lift_restriction", { userId: "u", role: "member", memberId: "m1" }).ok).toBe(true);
    expect(reqAction(r(), "lift_restriction", { userId: "a", role: "club-admin", memberId: "m9" }, { note: "ok" }).ok).toBe(false);
    expect(reqAction(r(), "lift_restriction", { userId: "a", role: "club-admin", memberId: "m9" }, { note: "Dispute resolved in writing" }).ok).toBe(true);
    expect(reqAction(r({ liftedAt: AWARE }), "lift_restriction", { userId: "u", role: "member", memberId: "m1" }).ok).toBe(false);
    expect(reqAction(r({ type: "access" }), "lift_restriction", { userId: "u", role: "member", memberId: "m1" }).ok).toBe(false);
    expect(reqAction(r(), "lift_restriction", { userId: "x", role: "member", memberId: "m2" }).ok).toBe(false);
  });
});
