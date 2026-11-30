import { describe, it, expect } from "vitest";
import { cleanFee, feeBlock, gstOf, onWithdraw, statusFromPayment, waiveProblem, type NominationFee } from "@/lib/nominations/fee";
import { createNominationFee, currentFee } from "@/lib/nominations/feeStore";
import { fakeDb } from "../../helpers/fakeDb";

const fee = (o: Partial<NominationFee> = {}): NominationFee => ({ paymentId: "PAY-1", amountCents: 5500, gstAmountCents: 500, label: "Nomination fee", status: "pending", refund: "until_close", ...o });

describe("cleanFee", () => {
  it("accepts a fee, defaults the label, refund rule and GST", () => {
    const r = cleanFee({ amountCents: 5500 });
    expect(r).toEqual({ ok: true, fee: { amountCents: 5500, label: "Nomination fee", gstIncluded: true, refund: "until_close" } });
  });
  it("clears with null", () => { expect(cleanFee(null)).toEqual({ ok: true, fee: null }); });
  it("rejects zero, negative, fractional and silly amounts", () => {
    for (const a of [0, -1, 10.5, 600000, "abc"]) expect(cleanFee({ amountCents: a }).ok, String(a)).toBe(false);
  });
  it("keeps an explicit no-GST and no-refund choice", () => {
    expect(cleanFee({ amountCents: 1000, gstIncluded: false, refund: "never", label: " Entry " })).toEqual({ ok: true, fee: { amountCents: 1000, label: "Entry", gstIncluded: false, refund: "never" } });
  });
});

describe("gst", () => {
  it("is a eleventh of a GST-inclusive price", () => {
    expect(gstOf(5500, true)).toBe(500);
    expect(gstOf(5500, false)).toBe(0);
  });
});

describe("approval gate", () => {
  it("blocks until paid or waived", () => {
    expect(feeBlock(undefined)).toBeNull();
    expect(feeBlock(fee())).toMatch(/hasn't been paid/);
    expect(feeBlock(fee({ status: "paid" }))).toBeNull();
    expect(feeBlock(fee({ status: "waived" }))).toBeNull();
    expect(feeBlock(fee({ status: "cancelled" }))).toMatch(/cancelled/);
    expect(feeBlock(fee({ status: "refund_due" }))).toMatch(/refund due/);
  });
});

describe("statusFromPayment", () => {
  it("follows the payment but never undoes a waiver or refund flag", () => {
    expect(statusFromPayment("pending", "paid")).toBe("paid");
    expect(statusFromPayment("pending", "pending")).toBe("pending");
    expect(statusFromPayment("paid", "pending")).toBe("paid");
    expect(statusFromPayment("waived", "pending")).toBe("waived");
    expect(statusFromPayment("refund_due", "paid")).toBe("refund_due");
    expect(statusFromPayment("paid", "refunded")).toBe("refunded");
  });
});

describe("waiver", () => {
  it("needs an administrator, not the nominee, and a reason", () => {
    expect(waiveProblem({ role: "member", isNominee: false, reason: "Hardship, confirmed by club" })).toMatch(/administrator/);
    expect(waiveProblem({ role: "association-admin", isNominee: true, reason: "Hardship, confirmed by club" })).toMatch(/your own/);
    expect(waiveProblem({ role: "association-admin", isNominee: false, reason: "short" })).toMatch(/reason/);
    expect(waiveProblem({ role: "association-admin", isNominee: false, reason: "Hardship, confirmed by club" })).toBeNull();
  });
});

describe("withdrawal", () => {
  const closes = "2026-12-31T00:00:00.000Z";
  it("cancels an unpaid fee", () => { expect(onWithdraw(fee(), closes)?.status).toBe("cancelled"); });
  it("flags a paid, refundable fee for refund before close only", () => {
    expect(onWithdraw(fee({ status: "paid" }), closes, new Date("2026-12-01"))?.status).toBe("refund_due");
    expect(onWithdraw(fee({ status: "paid" }), closes, new Date("2027-01-02"))).toBeNull();
    expect(onWithdraw(fee({ status: "paid", refund: "never" }), closes, new Date("2026-12-01"))).toBeNull();
  });
  it("does nothing without a fee or for a waiver", () => {
    expect(onWithdraw(null, closes)).toBeNull();
    expect(onWithdraw(fee({ status: "waived" }), closes)).toBeNull();
  });
});

describe("feeStore", () => {
  it("creates a pending payment in dollars and reads it back as paid once paid", async () => {
    const { db, data } = fakeDb({});
    const f = await createNominationFee(db, { fee: { amountCents: 5500, label: "Nomination fee", gstIncluded: true, refund: "until_close" }, memberId: "m1", nominationId: "nom-1", windowId: "w1", windowTitle: "U16 Girls", seasonYear: "2027", scopeType: "association", scopeId: "a1", by: "u1" });
    expect(f).toMatchObject({ amountCents: 5500, gstAmountCents: 500, status: "pending" });
    expect(data.payments[0]).toMatchObject({ memberId: "m1", amount: 55, status: "pending", kind: "nomination-fee", associationId: "a1", nominationId: "nom-1" });
    expect((await currentFee(db, f))!.status).toBe("pending");
    data.payments[0].status = "paid";
    data.payments[0].paidDate = new Date("2026-12-02");
    const paid = (await currentFee(db, f))!;
    expect(paid.status).toBe("paid");
    expect(paid.paidAt).toBe("2026-12-02T00:00:00.000Z");
  });
});
