import { describe, expect, it } from "vitest";
import { centsToDecimal, grandTotals, isPayableCentrally, statementsByPayee, type CentralLine } from "@/lib/officiating/centralPayments";

const line = (o: Partial<CentralLine>): CentralLine => ({ paymentLineId: "l", associationId: "bha", umpireId: "u1", amountCents: 5000, currency: "AUD", status: "approved", payoutMethod: "central", ...o });

describe("central umpire payments", () => {
  it("one statement per person across associations, with each association's share", () => {
    const s = statementsByPayee([
      line({ paymentLineId: "a", associationId: "bha", payeePersonId: "P1", amountCents: 6000 }),
      line({ paymentLineId: "b", associationId: "gha", payeePersonId: "P1", amountCents: 7500, guest: true }),
      line({ paymentLineId: "c", associationId: "gha", payeePersonId: "P2", amountCents: 4000 }),
    ]);
    expect(s).toHaveLength(2);
    const p1 = s.find((x) => x.payeePersonId === "P1")!;
    expect(p1.totals).toEqual({ AUD: 13500 });
    expect(p1.byAssociation).toEqual({ bha: { AUD: 6000 }, gha: { AUD: 7500 } });
    expect(p1.guestLines).toBe(1);
    expect(grandTotals(s)).toEqual({ AUD: 17500 });
  });
  it("falls back to the umpire id and keeps currencies apart", () => {
    const s = statementsByPayee([line({ umpireId: "U9", amountCents: 100 }), line({ umpireId: "U9", amountCents: 200, currency: "nzd" })]);
    expect(s[0].payeePersonId).toBe("U9");
    expect(s[0].totals).toEqual({ AUD: 100, NZD: 200 });
  });
  it("only approved, priced, central, unbatched lines are payable", () => {
    expect(isPayableCentrally(line({}))).toBe(true);
    expect(isPayableCentrally(line({ status: "pending" }))).toBe(false);
    expect(isPayableCentrally(line({ status: "paid" }))).toBe(false);
    expect(isPayableCentrally(line({ payoutMethod: "association" }))).toBe(false);
    expect(isPayableCentrally(line({ amountCents: null }))).toBe(false);
    expect(isPayableCentrally(line({ amountCents: 0 }))).toBe(false);
    expect(isPayableCentrally(line({ batchId: "PAY-1" }))).toBe(false);
  });
  it("formats cents for a payment file", () => {
    expect(centsToDecimal(12345)).toBe("123.45");
    expect(centsToDecimal(5)).toBe("0.05");
    expect(centsToDecimal(-10)).toBe("0.00");
  });
});
