import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";

vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: async () => undefined }));
import { applyAction, message, type Actor, type Transfer } from "@/lib/transfers/rules";
import { completeSecondClubOnPayment, divisionConflict, memberCanPlayForClubFilter, seasonYearNow } from "@/lib/transfers/secondClub";

const base = (o: Partial<Transfer> = {}): Transfer => ({ transferId: "t1", kind: "second_club", ageCategory: "senior", memberId: "M1", fromClubId: "c1", fromClubName: "Home", toClubId: "c2", toClubName: "Away", requiresClearance: false, status: "requested", requestedBy: "u", steps: [], createdAt: "", updatedAt: "", ...o });
const actor = (o: Partial<Actor> = {}): Actor => ({ userId: "u2", isRequester: false, isDestination: false, isSource: false, isAssociation: false, isSubject: false, ...o });
const NOW = new Date("2027-03-01T00:00:00Z");

describe("playing for a second club", () => {
  it("is refused when the player already has a team in that age category at their own club", () => {
    const teams = [{ teamId: "t-j", name: "Under 14", ageCategory: "junior", roster: [{ memberId: "M1", status: "active" }] }, { teamId: "t-m", name: "Masters 1", ageCategory: "masters", roster: [{ memberId: "M2" }] }];
    expect(divisionConflict(teams, "M1", "junior")).toEqual({ teamId: "t-j", name: "Under 14" });
    expect(divisionConflict(teams, "M1", "senior")).toBeNull(); // a different category is fine: seniors for one club, masters for another
    expect(divisionConflict(teams, "M1", "masters")).toBeNull();
    expect(divisionConflict([{ ...teams[0], roster: [{ memberId: "M1", status: "inactive" }] }], "M1", "junior")).toBeNull();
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
