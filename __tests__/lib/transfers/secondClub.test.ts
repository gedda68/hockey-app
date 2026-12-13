import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";

vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: async () => undefined }));
import { applyAction, message, type Actor, type Transfer } from "@/lib/transfers/rules";
import { completeSecondClubOnPayment, divisionOffered, divisionsOf, memberCanPlayForClubFilter, seasonYearNow } from "@/lib/transfers/secondClub";

const base = (o: Partial<Transfer> = {}): Transfer => ({ transferId: "t1", kind: "second_club", ageCategory: "senior", memberId: "M1", fromClubId: "c1", fromClubName: "Home", toClubId: "c2", toClubName: "Away", requiresClearance: false, status: "requested", requestedBy: "u", steps: [], createdAt: "", updatedAt: "", ...o });
const actor = (o: Partial<Actor> = {}): Actor => ({ userId: "u2", isRequester: false, isDestination: false, isSource: false, isAssociation: false, isSubject: false, ...o });
const NOW = new Date("2027-03-01T00:00:00Z");

describe("playing for a second club", () => {
  it("is allowed only when the player's own club does not offer that division or grade", () => {
    const teams = [
      { teamId: "t-u14", name: "Under 14 Boys", ageCategory: "junior", division: { name: "Under 14" }, grade: "A", status: "active" },
      { teamId: "t-d1", name: "Division 1", ageCategory: "senior", division: { name: "Division 1" }, status: "active" },
      { teamId: "t-old", name: "Under 16", ageCategory: "junior", division: { name: "Under 16" }, status: "archived" },
    ];
    expect(divisionOffered(teams, { ageCategory: "junior", division: "under 14" })).toEqual({ teamId: "t-u14", name: "Under 14 Boys" });
    expect(divisionOffered(teams, { ageCategory: "junior", division: "Under 14", grade: "A" })).not.toBeNull();
    expect(divisionOffered(teams, { ageCategory: "junior", division: "Under 14", grade: "B" })).toBeNull(); // they offer A grade, not B
    expect(divisionOffered(teams, { ageCategory: "junior", division: "Under 16" })).toBeNull(); // archived team: not offered
    expect(divisionOffered(teams, { ageCategory: "junior", division: "Under 12" })).toBeNull();
    expect(divisionOffered(teams, { ageCategory: "masters", division: "Division 1" })).toBeNull(); // seniors for one club, masters for another
    expect(divisionOffered(teams, { ageCategory: "senior", division: "Division 1" })).not.toBeNull();
  });

  it("lists the divisions a club offers, without inactive teams or duplicates", () => {
    const teams = [{ ageCategory: "junior", division: { name: "Under 14" }, grade: "A", status: "active" }, { ageCategory: "junior", division: { name: "Under 14" }, grade: "A", status: "active" }, { ageCategory: "senior", name: "Division 2", status: "inactive" }];
    expect(divisionsOf(teams)).toEqual([{ ageCategory: "junior", division: "Under 14", grade: "A" }]);
  });

  it("goes accept, then release, then permission with no fee: granted straight away and no move", () => {
    const a = applyAction(base({ status: "requested" }), "accept", actor({ isDestination: true }), {}, NOW);
    expect(a).toMatchObject({ ok: true, patch: { status: "awaiting_release" } });
    const r = applyAction(base({ status: "awaiting_release" }), "release", actor({ isSource: true }), { feeCents: 0 }, NOW);
    expect(r).toMatchObject({ ok: true, effect: "grant", patch: { status: "completed", releaseFeeCents: 0 } });
  });

  it("with a release fee waits for payment instead, and the fee is set by the releasing club", () => {
    const r = applyAction(base({ status: "awaiting_release" }), "release", actor({ isSource: true }), { feeCents: 2500 }, NOW);
    expect(r).toMatchObject({ ok: true, effect: "fee", notify: "fee_due", patch: { status: "awaiting_payment", releaseFeeCents: 2500 } });
    expect(message("fee_due", { ...base(), releaseFeeCents: 2500 }).title).toContain("$25.00");
  });

  it("the fee is capped and cannot be negative; only the releasing club can release", () => {
    expect(applyAction(base({ status: "awaiting_release" }), "release", actor({ isSource: true }), { feeCents: -5 }, NOW)).toMatchObject({ ok: true, effect: "grant" });
    expect(applyAction(base({ status: "awaiting_release" }), "release", actor({ isSource: true }), { feeCents: 99_999_999 }, NOW)).toMatchObject({ ok: true, patch: { releaseFeeCents: 1_000_000 } });
    expect(applyAction(base({ status: "awaiting_release" }), "release", actor({ isDestination: true }), {}, NOW)).toMatchObject({ ok: false, status: 403 });
  });

  it("an ordinary transfer still moves the player", () => {
    expect(applyAction(base({ kind: "move", status: "awaiting_release" }), "release", actor({ isSource: true }), {}, NOW)).toMatchObject({ ok: true, effect: "move" });
  });

  it("owing fees still blocks the release", () => {
    expect(applyAction(base({ status: "awaiting_release" }), "release", actor({ isSource: true }), { owingCents: 1000 }, NOW)).toMatchObject({ ok: false, status: 409 });
  });

  it("lets the player be placed in the second club's teams this season only", () => {
    const f = memberCanPlayForClubFilter("c2", NOW);
    expect(JSON.stringify(f)).toContain('"secondaryClubs":{"$elemMatch":{"clubId":"c2","seasonYear":{"$gte":"2027"}}}');
    expect(seasonYearNow(NOW)).toBe("2027");
  });

  it("grants the permission when the release fee is paid, once", async () => {
    const t = base({ status: "awaiting_payment", feePaymentId: "PAY1", releaseFeeCents: 2500, seasonYear: "2027" });
    const store: { transfers: Record<string, unknown>[]; members: Record<string, unknown>[] } = { transfers: [{ ...t }], members: [{ memberId: "M1" }] };
    const db = { collection: (n: "transfers" | "members") => ({
      find: () => ({ toArray: async () => store[n].filter((x) => x.status === "awaiting_payment" && x.feePaymentId === "PAY1") }),
      updateOne: async (f: Record<string, unknown>, u: { $set?: Record<string, unknown>; $push?: Record<string, unknown> }) => {
        const d = store[n].find((x) => x.memberId === f.memberId || x.transferId === f.transferId);
        if (!d || (f.status && d.status !== f.status)) return { modifiedCount: 0 };
        Object.assign(d, u.$set ?? {});
        for (const [k, v] of Object.entries(u.$push ?? {})) ((d[k] ??= []) as unknown[]).push(v);
        return { modifiedCount: 1 };
      },
    }) } as unknown as Db;
    expect(await completeSecondClubOnPayment(db, ["PAY1"], NOW)).toBe(1);
    expect(store.transfers[0].status).toBe("completed");
    expect((store.members[0].secondaryClubs as { clubId: string; ageCategory: string }[])[0]).toMatchObject({ clubId: "c2", ageCategory: "senior" });
    expect(await completeSecondClubOnPayment(db, ["PAY1"], NOW)).toBe(0);
  });
});

describe("recalling or cancelling a second-club permission", async () => {
  const { applyAction } = await import("@/lib/transfers/rules");
  const now = new Date("2026-06-01T00:00:00Z");
  const t: Record<string, unknown> = { transferId: "t1", kind: "second_club", status: "completed", memberId: "m", fromClubId: "a", toClubId: "b", requiresClearance: false, steps: [], requestedBy: "u", createdAt: "", updatedAt: "", releaseFeeCents: 1000 };
  const who = (o: object) => ({ userId: "x", isRequester: false, isDestination: false, isSource: false, isAssociation: false, isSubject: false, ...o });
  it("the player's own club can recall a week or more before the next match, not inside it", () => {
    expect(applyAction(t as never, "recall", who({ isSource: true }), { nextMatchStart: "2026-06-10T00:00:00Z" }, now)).toMatchObject({ ok: true, effect: "revoke", patch: { status: "recalled" } });
    expect(applyAction(t as never, "recall", who({ isSource: true }), { nextMatchStart: "2026-06-05T00:00:00Z" }, now)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction(t as never, "recall", who({ isSource: true }), {}, now)).toMatchObject({ ok: true });
    expect(applyAction(t as never, "recall", who({ isDestination: true }), {}, now)).toMatchObject({ ok: false, status: 403 });
  });
  it("injury, illness or exceptional circumstances cancels at any time with a reason", () => {
    expect(applyAction(t as never, "cancel_exceptional", who({ isRequester: true }), { note: "Torn knee ligament, out all season" }, now)).toMatchObject({ ok: true, effect: "revoke", patch: { status: "cancelled" } });
    expect(applyAction(t as never, "cancel_exceptional", who({ isRequester: true }), { note: "hurt" }, now)).toMatchObject({ ok: false });
    expect(applyAction(t as never, "cancel_exceptional", who({}), { note: "Torn knee ligament, out all season" }, now)).toMatchObject({ ok: false, status: 403 });
  });
  it("only applies to an agreed second-club permission", () => {
    expect(applyAction({ ...t, kind: undefined } as never, "recall", who({ isSource: true }), {}, now)).toMatchObject({ ok: false, status: 409 });
    expect(applyAction({ ...t, status: "requested" } as never, "recall", who({ isSource: true }), {}, now)).toMatchObject({ ok: false, status: 409 });
  });
});
