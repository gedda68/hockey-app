import { describe, expect, it } from "vitest";
import { ageEligible, applyAction, genderProblem, poolGender, noticeProblem, offerProblem, sameLevel, squadStanding, type Actor, type Applied, type PoolOffer } from "@/lib/pool/rules";

const NOW = new Date("2026-06-01T00:00:00+10:00");
const none: Actor = { userId: "u", isOwner: false, isRequester: false, isPlayerSide: false, isOfferer: false };
const offer = (o: Partial<PoolOffer> = {}): PoolOffer => ({ poolId: "p1", memberId: "m1", memberName: "Sam Jones", ageGroup: "Under 16", tier: "city", seasonYear: "2026", associationId: "bris", associationName: "Brisbane", associationLevel: 2, offeredBy: "u", offeredVia: "player", status: "in_pool", steps: [], createdAt: "", updatedAt: "", ...o });
const tournament = { tournamentId: "t1", title: "State U16s", startDate: "2026-06-20" };
const req = { associationId: "rock", associationName: "Rockhampton", tournamentName: "State U16s", tournamentStart: "2026-06-20", requestedBy: "u2", requestedAt: "" };

describe("age groups", () => {
  it("accepts a player in the age group and rejects others or unknown birth dates", () => {
    expect(ageEligible("2011-03-02", "Under 16", 2026)).toBe(true);   // 15
    expect(ageEligible("2005-03-02", "Under 16", 2026)).toBe(false);  // 21
    expect(ageEligible("2007-01-01", "Under 21", 2026)).toBe(true);
    expect(ageEligible("2000-01-01", "Opens", 2026)).toBe(true);
    expect(ageEligible("1980-01-01", "Masters 40", 2026)).toBe(true); // 46: 40-49
    expect(ageEligible("1990-01-01", "Masters 40", 2026)).toBe(false);
    expect(ageEligible(undefined, "Under 16", 2026)).toBe(false);
    expect(ageEligible("2011-03-02", "Nonsense", 2026)).toBe(false);
  });
});

describe("the seven day rule", () => {
  it("needs a week's notice before the tournament", () => {
    expect(noticeProblem("2026-06-20", NOW)).toBeNull();
    expect(noticeProblem("2026-06-08", NOW)).toBeNull();   // exactly 7 days
    expect(noticeProblem("2026-06-07", NOW)).toMatch(/at least 7 days/);
    expect(noticeProblem(undefined, NOW)).toMatch(/no start date/);
  });
});

describe("who can be offered", () => {
  const wins = [{ windowId: "wc", associationLevel: "city" }, { windowId: "ws", associationLevel: "state" }];
  const nom = (windowId: string, extra = {}) => ({ windowId, status: "accepted", ageGroup: "Under 16", season: "2026", ...extra });
  it("city and state pools exclude players in the full squad", () => {
    expect(squadStanding("city", [nom("wc")], wins, "Under 16", "2026")).toBe("selected");
    expect(offerProblem("city", "selected", "Under 16")).toMatch(/full Under 16 squad/);
    expect(offerProblem("city", "none", "Under 16")).toBeNull();
    expect(squadStanding("city", [nom("ws")], wins, "Under 16", "2026")).toBe("none"); // state squad doesn't count against the city pool
  });
  it("the national pool only takes state reserve or shadow players", () => {
    expect(squadStanding("national", [nom("ws", { isShadow: true })], wins, "Under 16", "2026")).toBe("shadow");
    expect(offerProblem("national", "shadow", "Under 16")).toBeNull();
    expect(offerProblem("national", "none", "Under 16")).toMatch(/reserve or shadow/);
    expect(offerProblem("national", "selected", "Under 16")).toMatch(/can't be offered to other states/);
  });
  it("ignores other age groups, seasons, unaccepted nominations and a city shadow for national", () => {
    expect(squadStanding("national", [nom("ws", { isShadow: true, ageGroup: "Under 18" })], wins, "Under 16", "2026")).toBe("none");
    expect(squadStanding("national", [nom("ws", { isShadow: true, season: "2025" })], wins, "Under 16", "2026")).toBe("none");
    expect(squadStanding("national", [nom("ws", { isShadow: true, status: "pending" })], wins, "Under 16", "2026")).toBe("none");
    expect(squadStanding("national", [nom("wc", { isShadow: true })], wins, "Under 16", "2026")).toBe("none");
  });
});

describe("same level", () => {
  it("is the same depth and a different association", () => {
    expect(sameLevel({ associationId: "a", level: 2 }, { associationId: "b", level: 2 })).toBe(true);
    expect(sameLevel({ associationId: "a", level: 2 }, { associationId: "a", level: 2 })).toBe(false);
    expect(sameLevel({ associationId: "a", level: 1 }, { associationId: "b", level: 2 })).toBe(false);
  });
});

describe("the approval flow", () => {
  const ok = (r: Applied) => { if (!r.ok) throw new Error(r.error); return r; };
  it("an offer waits for the player's association, which can approve or decline with a reason", () => {
    const o = offer({ status: "pending_approval" });
    expect(applyAction(o, "approve", none, {}, NOW)).toMatchObject({ ok: false, status: 403 });
    expect(ok(applyAction(o, "approve", { ...none, isOwner: true }, {}, NOW)).patch.status).toBe("in_pool");
    expect(applyAction(o, "decline_offer", { ...none, isOwner: true }, { note: "no" }, NOW)).toMatchObject({ ok: false });
    expect(ok(applyAction(o, "decline_offer", { ...none, isOwner: true }, { note: "Not eligible for this age group this year" }, NOW)).patch.status).toBe("declined");
  });
  it("only an association at the same level (the requester) can ask, and needs a week's notice", () => {
    const o = offer();
    expect(applyAction(o, "request", none, { tournament }, NOW)).toMatchObject({ ok: false, status: 403 });
    const r = ok(applyAction(o, "request", { ...none, isRequester: true }, { tournament, requesterAssociationId: "rock", requesterName: "Rockhampton" }, NOW));
    expect(r.patch.status).toBe("requested");
    expect(r.patch.request).toMatchObject({ associationId: "rock", tournamentStart: "2026-06-20" });
    expect(applyAction(o, "request", { ...none, isRequester: true }, { tournament: { ...tournament, startDate: "2026-06-05" } }, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(o, "request", { ...none, isRequester: true }, {}, NOW)).toMatchObject({ ok: false });
  });
  it("the player's association releases with a fee, the asking association accepts, then the player agrees", () => {
    let o = offer({ status: "requested", request: req });
    const rel = ok(applyAction(o, "release", { ...none, isOwner: true }, { feeCents: 2500 }, NOW));
    expect(rel.patch).toMatchObject({ status: "awaiting_acceptance", releaseFeeCents: 2500 });
    o = offer({ status: "awaiting_acceptance", request: req, releaseFeeCents: 2500 });
    expect(applyAction(o, "accept", { ...none, isOwner: true }, {}, NOW)).toMatchObject({ ok: false, status: 403 });
    expect(ok(applyAction(o, "accept", { ...none, isRequester: true }, {}, NOW)).patch.status).toBe("awaiting_consent");
    o = offer({ status: "awaiting_consent", request: req, releaseFeeCents: 2500 });
    expect(applyAction(o, "consent", { ...none, isRequester: true }, {}, NOW)).toMatchObject({ ok: false, status: 403 });
    const c = ok(applyAction(o, "consent", { ...none, isPlayerSide: true }, {}, NOW));
    expect(c.patch.status).toBe("awaiting_payment");
    expect(c.effect).toBe("fee");
  });
  it("with no fee, consent completes it straight away", () => {
    const o = offer({ status: "awaiting_consent", request: req, releaseFeeCents: 0 });
    const c = ok(applyAction(o, "consent", { ...none, isPlayerSide: true }, {}, NOW));
    expect(c.patch.status).toBe("loaned");
    expect(c.effect).toBe("grant");
  });
  it("every step after the request is blocked once it is within a week of the tournament", () => {
    const late = new Date("2026-06-15T00:00:00+10:00");
    expect(applyAction(offer({ status: "requested", request: req }), "release", { ...none, isOwner: true }, {}, late)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(offer({ status: "awaiting_acceptance", request: req }), "accept", { ...none, isRequester: true }, {}, late)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(offer({ status: "awaiting_consent", request: req }), "consent", { ...none, isPlayerSide: true }, {}, late)).toMatchObject({ ok: false, status: 409 });
  });
  it("a refusal, decline or withdrawal puts the player back in the pool without the request or fee", () => {
    for (const [status, action, who] of [["requested", "refuse_release", "isOwner"], ["awaiting_acceptance", "decline", "isRequester"], ["awaiting_consent", "decline_consent", "isPlayerSide"], ["awaiting_consent", "withdraw_request", "isRequester"]] as const) {
      const r = ok(applyAction(offer({ status, request: req, releaseFeeCents: 100 }), action, { ...none, [who]: true }, { note: "Not available for that tournament" }, NOW));
      expect(r.patch).toMatchObject({ status: "in_pool", releaseFeeCents: 0 });
      expect(r.unsetRequest).toBe(true);
    }
    expect(applyAction(offer({ status: "requested", request: req }), "refuse_release", { ...none, isOwner: true }, { note: "no" }, NOW)).toMatchObject({ ok: false });
  });
  it("can't withdraw once the fee is waiting to be paid, and finished offers are closed", () => {
    expect(applyAction(offer({ status: "awaiting_payment", request: req }), "withdraw_request", { ...none, isRequester: true }, {}, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(offer({ status: "awaiting_payment", request: req }), "withdraw_offer", { ...none, isOfferer: true }, {}, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(offer({ status: "loaned" }), "withdraw_offer", { ...none, isOfferer: true }, {}, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(offer({ status: "withdrawn" }), "approve", { ...none, isOwner: true }, {}, NOW)).toMatchObject({ ok: false, status: 409 });
  });
  it("the player, the person who offered or the association can take a player out", () => {
    for (const who of ["isOfferer", "isPlayerSide", "isOwner"] as const) expect(ok(applyAction(offer(), "withdraw_offer", { ...none, [who]: true }, {}, NOW)).patch.status).toBe("withdrawn");
    expect(applyAction(offer(), "withdraw_offer", none, {}, NOW)).toMatchObject({ ok: false, status: 403 });
  });
  it("caps the release fee", () => {
    const r = ok(applyAction(offer({ status: "requested", request: req }), "release", { ...none, isOwner: true }, { feeCents: 99_999_999 }, NOW));
    expect(r.patch.releaseFeeCents).toBe(1_000_000);
    expect(ok(applyAction(offer({ status: "requested", request: req }), "release", { ...none, isOwner: true }, { feeCents: -5 }, NOW)).patch.releaseFeeCents).toBe(0);
  });
});

describe("recall and cancellation", () => {
  const ok2 = (r: Applied) => { if (!r.ok) throw new Error(r.error); return r; };
  const loaned = (extra: Partial<PoolOffer> = {}) => offer({ status: "loaned", request: req, releaseFeeCents: 2500, feePaymentId: "PAY-1", ...extra });
  it("the player's own association can recall a week or more before the tournament, and the fee is refunded", () => {
    const r = ok2(applyAction(loaned(), "recall", { ...none, isOwner: true }, { note: "Needed for our own team" }, NOW));
    expect(r.patch.status).toBe("recalled");
    expect(r.effect).toBe("revoke");
  });
  it("refuses a recall inside the last week, or by anyone else", () => {
    const late = new Date("2026-06-15T00:00:00+10:00");
    expect(applyAction(loaned(), "recall", { ...none, isOwner: true }, {}, late)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(loaned(), "recall", { ...none, isRequester: true }, {}, NOW)).toMatchObject({ ok: false, status: 403 });
    expect(applyAction(loaned(), "recall", { ...none, isPlayerSide: true }, {}, NOW)).toMatchObject({ ok: false, status: 403 });
  });
  it("injury, illness or exceptional circumstances can cancel at any time, with a reason", () => {
    const late = new Date("2026-06-19T00:00:00+10:00");
    for (const who of ["isPlayerSide", "isOwner", "isRequester"] as const) {
      const r = ok2(applyAction(loaned(), "cancel_exceptional", { ...none, [who]: true }, { note: "Broken wrist, out for the season" }, late));
      expect(r.patch.status).toBe("cancelled");
      expect(r.effect).toBe("revoke");
    }
    expect(applyAction(loaned(), "cancel_exceptional", { ...none, isPlayerSide: true }, { note: "hurt" }, NOW)).toMatchObject({ ok: false });
    expect(applyAction(loaned(), "cancel_exceptional", none, { note: "Broken wrist, out for the season" }, NOW)).toMatchObject({ ok: false, status: 403 });
  });
  it("after a cancellation the asking association can ask for someone else only if a week remains", () => {
    const other = offer({ poolId: "p2", memberId: "m2" });
    expect(applyAction(other, "request", { ...none, isRequester: true }, { tournament }, NOW).ok).toBe(true);
    expect(applyAction(other, "request", { ...none, isRequester: true }, { tournament }, new Date("2026-06-15T00:00:00+10:00"))).toMatchObject({ ok: false, status: 409 });
  });
  it("nothing to recall before the loan is agreed, or once it has ended", () => {
    expect(applyAction(offer({ status: "requested", request: req }), "recall", { ...none, isOwner: true }, {}, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(loaned({ status: "recalled" }), "cancel_exceptional", { ...none, isOwner: true }, { note: "Broken wrist, out for the season" }, NOW)).toMatchObject({ ok: false, status: 409 });
  });
});

describe("gender pools", () => {
  it("reads gender from the forms records hold it in", () => {
    expect(poolGender("Male")).toBe("male");
    expect(poolGender("gender-female")).toBe("female");
    expect(poolGender("F")).toBe("female");
    expect(poolGender("Female")).toBe("female");
    expect(poolGender("Other")).toBeNull();
    expect(poolGender(undefined)).toBeNull();
  });
  it("a men's or women's tournament takes only that pool; a mixed one takes either", () => {
    expect(genderProblem("female", "female")).toBeNull();
    expect(genderProblem("female", "male")).toMatch(/men and boys/);
    expect(genderProblem("male", "female")).toMatch(/women and girls/);
    expect(genderProblem("male", "mixed")).toBeNull();
    expect(genderProblem(undefined, "male")).not.toBeNull();
  });
  it("asking for a player is refused when the tournament is for the other gender", () => {
    const o = offer({ gender: "female" });
    const a = { ...none, isRequester: true };
    expect(applyAction(o, "request", a, { tournament: { ...tournament, gender: "male" } }, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(o, "request", a, { tournament: { ...tournament, gender: "female" } }, NOW).ok).toBe(true);
    expect(applyAction(o, "request", a, { tournament: { ...tournament, gender: "mixed" } }, NOW).ok).toBe(true);
  });
});
