import { describe, expect, it } from "vitest";
import { stageOf, totalsOf, totalsByOrg, type PayItem } from "@/lib/officiating/payLifecycle";
import { maskedPayout, validPayout } from "@/lib/payments/payee";

const item = (o: Partial<PayItem>): PayItem => ({ key: "k", fixtureId: "f", associationId: "bha", description: "d", role: "umpire", stage: "allocated", amountCents: 1000, estimated: false, ...o });

describe("stageOf", () => {
  it("walks allocated, accepted, completed, approved, paid", () => {
    expect(stageOf({ allocationStatus: "assigned", fixtureStatus: "scheduled" })).toBe("allocated");
    expect(stageOf({ allocationStatus: "accepted", fixtureStatus: "scheduled" })).toBe("accepted");
    expect(stageOf({ allocationStatus: "accepted", fixtureStatus: "completed" })).toBe("completed");
    expect(stageOf({ allocationStatus: "accepted", fixtureStatus: "completed", lineStatus: "approved" })).toBe("approved");
    expect(stageOf({ allocationStatus: "accepted", fixtureStatus: "completed", lineStatus: "paid" })).toBe("paid");
  });
  it("handles declined and cancelled, but a paid line always shows as paid", () => {
    expect(stageOf({ allocationStatus: "declined" })).toBe("declined");
    expect(stageOf({ allocationStatus: "accepted", fixtureStatus: "cancelled" })).toBe("cancelled");
    expect(stageOf({ allocationStatus: "declined", lineStatus: "paid" })).toBe("paid");
  });
});

describe("totals", () => {
  const items = [item({ stage: "paid", amountCents: 5000 }), item({ stage: "completed", amountCents: 3000 }), item({ stage: "approved", amountCents: 2000 }), item({ stage: "accepted", amountCents: 4000 }), item({ stage: "declined", amountCents: 9000 }), item({ stage: "allocated", amountCents: null })];
  it("splits paid, outstanding and upcoming, ignoring declined", () => {
    expect(totalsOf(items)).toEqual({ paidCents: 5000, outstandingCents: 5000, upcomingCents: 4000, unpricedCount: 1 });
  });
  it("groups by organisation, most owed first", () => {
    const t = totalsByOrg([item({ associationId: "a", associationName: "A", stage: "completed", amountCents: 100 }), item({ associationId: "b", associationName: "B", stage: "completed", amountCents: 900 })]);
    expect(t.map((x) => x.associationId)).toEqual(["b", "a"]);
  });
});

describe("payout details", () => {
  it("accepts and formats bank details, hides the account number when masked", () => {
    const r = validPayout({ method: "bank", accountName: "Sam Ump", bsb: "123456", accountNumber: "12345678" });
    expect(r.ok && r.value.bsb).toBe("123-456");
    expect(r.ok && maskedPayout(r.value)).toBe("Bank 123-456 •••• 678");
  });
  it("rejects bad input", () => {
    expect(validPayout({ method: "bank", accountName: "x", bsb: "12", accountNumber: "12345678" }).ok).toBe(false);
    expect(validPayout({ method: "paypal", paypalEmail: "nope" }).ok).toBe(false);
    expect(validPayout({ method: "payid", payid: "" }).ok).toBe(false);
    expect(validPayout({ method: "payid", payid: "a@b.co", abn: "123" }).ok).toBe(false);
    expect(validPayout({ method: "cheque" }).ok).toBe(false);
    expect(maskedPayout(null)).toBe("Not set up");
  });
});

import { paidSlots } from "@/lib/officiating/autoPayLines";
describe("attendance and who is paid", () => {
  it("a no-show is not paid and shows as did not attend", () => {
    expect(stageOf({ allocationStatus: "accepted", fixtureStatus: "completed", attendance: "no_show" })).toBe("no_show");
    expect(stageOf({ allocationStatus: "accepted", fixtureStatus: "completed", attendance: "no_show", lineStatus: "paid" })).toBe("paid");
  });
  it("pays everyone who worked it, not standbys, decliners or no-shows", () => {
    const slots = [{ umpireId: "a" }, { umpireId: "b", isStandby: true }, { umpireId: "c", allocationStatus: "declined" }, { umpireId: "d", attendance: "no_show" }, { umpireId: "e", allocationStatus: "accepted", attendance: "attended" }];
    expect(paidSlots(slots).map((s) => s.umpireId)).toEqual(["a", "e"]);
  });
});
