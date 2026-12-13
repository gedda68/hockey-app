import { describe, expect, it } from "vitest";
import { parseStatement, reconcile, toCents, toDay, type PayLike } from "@/lib/finance/reconcile";

const P = (id: string, cents: number, ref: string, status = "pending", extra: Partial<PayLike> = {}): PayLike => ({ paymentId: id, amountCents: cents, status, reference: ref, ...extra });

describe("statement parsing", () => {
  it("reads dates and money in common bank formats", () => {
    expect(toDay("14/03/2027")).toBe("2027-03-14");
    expect(toDay("2027-03-14T10:00:00Z")).toBe("2027-03-14");
    expect(toCents("$1,234.50")).toBe(123450);
    expect(toCents("(20.00)")).toBe(-2000);
    expect(toCents("abc")).toBeNull();
  });
  it("finds the columns, keeps quoted commas, and supports separate credit and debit columns", () => {
    const r = parseStatement('Date,Description,Debit,Credit\n14/03/2027,"Transfer, ABC123456 Smith",,55.00\n15/03/2027,Bank fee,2.00,');
    expect(r.ok && r.lines).toEqual([{ row: 2, date: "2027-03-14", description: "Transfer, ABC123456 Smith", amountCents: 5500 }, { row: 3, date: "2027-03-15", description: "Bank fee", amountCents: -200 }]);
  });
  it("explains a file it cannot read", () => {
    expect(parseStatement("hello")).toMatchObject({ ok: false });
    expect(parseStatement("Foo,Bar\n1,2")).toMatchObject({ ok: false });
  });
});

describe("matching", () => {
  const lines = [
    { row: 2, date: "2027-03-14", description: "PAYID from J SMITH ref ABC123456XYZ", amountCents: 5500 },
    { row: 3, date: "2027-03-14", description: "Deposit", amountCents: 7000 },
    { row: 4, date: "2027-03-15", description: "Unknown deposit", amountCents: 999 },
    { row: 5, date: "2027-03-15", description: "Bank fee", amountCents: -200 },
    { row: 6, date: "2027-03-16", description: "pay DEF123456UVW", amountCents: 4000 },
  ];
  const pays = [P("p1", 5500, "ABC123456XYZ"), P("p2", 7000, "NOREF12345"), P("p3", 3000, "DEF123456UVW"), P("p4", 2500, "OLD1234567", "paid", { method: "transfer", paidDate: "2027-03-15T00:00:00Z" })];
  const r = reconcile(lines, pays);

  it("matches by reference and amount, then by a unique amount", () => {
    expect(r.matched.map((m) => `${m.payment.paymentId}:${m.how}`)).toEqual(["p1:reference", "p2:amount"]);
  });
  it("lists unexplained money, differing amounts, hand-paid items missing from the statement, and ignores debits", () => {
    expect(r.unmatchedLines.map((l) => l.row)).toEqual([4]);
    expect(r.amountDiffers.map((d) => d.payment.paymentId)).toEqual(["p3"]);
    expect(r.notOnStatement.map((p) => p.paymentId)).toEqual(["p4"]);
    expect(r.ignoredDebits).toBe(1);
  });
  it("does not guess when two waiting payments have the same amount", () => {
    const rr = reconcile([{ row: 2, date: "2027-03-14", description: "Deposit", amountCents: 1000 }], [P("a", 1000, "AAAAAA1111"), P("b", 1000, "BBBBBB2222")]);
    expect(rr.matched).toHaveLength(0);
    expect(rr.unmatchedLines).toHaveLength(1);
  });
  it("flags a payment that is already paid so it is not marked twice", () => {
    const rr = reconcile([{ row: 2, date: "2027-03-14", description: "ref ABC123456XYZ", amountCents: 5500 }], [P("p1", 5500, "ABC123456XYZ", "paid")]);
    expect(rr.matched[0].alreadyPaid).toBe(true);
  });
});
