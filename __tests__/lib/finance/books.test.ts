import { describe, expect, it } from "vitest";
import { basSummary, cleanBudget, csvCell, financialYear, gstOf, inYear, profitAndLoss, quarterOf, rowsFromLedger, rowsFromManual, rowsFromPayments, validEntry, xeroStatementCsv, yearRange, type Row } from "@/lib/finance/books";

const row = (o: Partial<Row>): Row => ({ id: "r", date: "2026-03-10", direction: "income", categoryId: "inc-sponsorship", description: "d", grossCents: 11000, gstCents: 1000, source: "manual", ...o });

describe("GST and years", () => {
  it("takes 1/11 of a GST-inclusive amount", () => { expect(gstOf(11000, "GST")).toBe(1000); expect(gstOf(11000, "FRE")).toBe(0); expect(gstOf(5000, "GST")).toBe(455); });
  it("uses the 1 July financial year", () => {
    expect(financialYear("2025-06-30")).toBe(2025); expect(financialYear("2025-07-01")).toBe(2026); expect(financialYear("2026-01-15")).toBe(2026);
    expect(yearRange(2026)).toEqual({ from: "2025-07-01", to: "2026-06-30" });
  });
  it("numbers BAS quarters from July", () => { expect(["2025-07-01", "2025-09-30", "2025-10-01", "2026-01-31", "2026-04-01", "2026-06-30"].map(quarterOf)).toEqual([1, 1, 2, 3, 4, 4]); });
});

describe("validEntry", () => {
  const ok = { direction: "expense", date: "2026-03-10", amount: "110.00", gst: "GST", categoryId: "exp-equipment", description: "Balls" };
  it("accepts a good entry and converts to cents", () => { const r = validEntry(ok); expect(r.ok && r.value.grossCents).toBe(11000); });
  it("rejects bad input", () => {
    for (const bad of [{ direction: "x" }, { date: "10/03/2026" }, { date: "2026-13-45" }, { amount: 0 }, { amount: "abc" }, { amount: 1e9 }, { gst: "maybe" }, { categoryId: "inc-grants" }, { categoryId: "nope" }, { description: " " }, { description: "x".repeat(201) }])
      expect(validEntry({ ...ok, ...bad }).ok).toBe(false);
  });
});

describe("rows from existing records", () => {
  const pay = { paymentId: "p1", status: "paid", paidDate: new Date("2026-02-01T10:00:00Z"), clubId: "c1", lineItems: [{ type: "club", name: "Club fee", amount: 110, gstIncluded: true }, { type: "association", associationId: "a1", name: "Levy", amount: 55, gstIncluded: false }, { type: "nomination", name: "Rep", amount: 22, gstIncluded: true }] };
  it("gives a club its own lines and an association the lines addressed to it", () => {
    const club = rowsFromPayments([pay], { type: "club", id: "c1" });
    expect(club.map((r) => [r.categoryId, r.grossCents, r.gstCents])).toEqual([["inc-registration", 11000, 1000], ["inc-nomination", 2200, 200]]);
    const assoc = rowsFromPayments([pay], { type: "association", id: "a1" });
    expect(assoc.map((r) => [r.grossCents, r.gstCents])).toEqual([[5500, 0]]);
    expect(rowsFromPayments([pay], { type: "association", id: "other" })).toEqual([]);
  });
  it("ignores unpaid payments and other clubs", () => {
    expect(rowsFromPayments([{ ...pay, status: "pending" }], { type: "club", id: "c1" })).toEqual([]);
    expect(rowsFromPayments([pay], { type: "club", id: "c2" })).toEqual([]);
  });
  it("reads the expense ledger and skips voided entries", () => {
    const rows = rowsFromLedger([{ entryId: "e1", status: "paid", date: "2026-03-01T00:00:00.000Z", amountCents: 4000, source: "umpire_honorarium", description: "Umpire" }, { entryId: "e2", status: "voided", date: "2026-03-01", amountCents: 100 }, { entryId: "e3", status: "paid", date: "2026-03-02", amountCents: 2200, gstIncluded: true, categoryName: "Misc" }]);
    expect(rows.map((r) => [r.categoryId, r.grossCents, r.gstCents])).toEqual([["exp-umpires", 4000, 0], ["exp-other", 2200, 200]]);
  });
  it("skips voided manual entries", () => {
    expect(rowsFromManual([{ entryId: "m1", status: "voided", direction: "income", date: "2026-03-01", grossCents: 100, gst: "FRE", categoryId: "inc-grants", description: "x" }])).toEqual([]);
  });
});

describe("profit and loss", () => {
  const rows = [row({ grossCents: 11000, gstCents: 1000 }), row({ id: "b", direction: "expense", categoryId: "exp-equipment", grossCents: 5500, gstCents: 500 }), row({ id: "c", categoryId: "inc-grants", grossCents: 20000, gstCents: 0 })];
  const r = profitAndLoss(rows, [{ categoryId: "inc-sponsorship", amountCents: 12000 }, { categoryId: "exp-equipment", amountCents: 4000 }]);
  it("reports net of GST with totals", () => {
    expect(r.totals).toMatchObject({ incomeCents: 30000, expenseCents: 5000, resultCents: 25000 });
    expect(r.gst).toEqual({ collectedCents: 1000, paidCents: 500, payableCents: 500 });
  });
  it("reads variance as better or worse than budget", () => {
    expect(r.income.find((l) => l.categoryId === "inc-sponsorship")!.varianceCents).toBe(-2000);
    expect(r.expenses[0]).toMatchObject({ actualCents: 5000, budgetCents: 4000, varianceCents: -1000 });
    expect(r.totals.budgetResultCents).toBe(8000);
  });
  it("shows a budgeted category with no spending", () => { expect(profitAndLoss([], [{ categoryId: "exp-travel", amountCents: 100 }]).expenses).toHaveLength(1); });
  it("filters to a financial year", () => { expect(inYear([row({ date: "2025-06-30" }), row({ date: "2025-07-01" })], 2026)).toHaveLength(1); });
});

describe("BAS and exports", () => {
  it("sums each quarter", () => {
    const q = basSummary([row({ date: "2025-08-01" }), row({ date: "2025-08-02", direction: "expense", categoryId: "exp-admin", grossCents: 2200, gstCents: 200 })]);
    expect(q[0]).toMatchObject({ g1SalesCents: 11000, gstCollectedCents: 1000, g11PurchasesCents: 2200, gstPaidCents: 200, netPayableCents: 800 });
    expect(q[1].g1SalesCents).toBe(0);
  });
  it("writes a Xero statement with signed amounts and d/m/y dates", () => {
    const csv = xeroStatementCsv([row({ id: "a", date: "2026-03-10", description: "Sponsor, Acme" }), row({ id: "b", date: "2026-03-11", direction: "expense", categoryId: "exp-admin", grossCents: 2500, gstCents: 0, description: "Stamps" })]);
    expect(csv.split("\n")).toEqual(["*Date,*Amount,Payee,Description,Reference", '10/03/2026,110.00,,"Sponsor, Acme [Sponsorship]",', "11/03/2026,-25.00,,Stamps [Administration],", ""]);
  });
  it("neutralises spreadsheet formulas and quotes", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(-5)).toBe("-5");
  });
});

describe("cleanBudget", () => {
  it("keeps only known, positive, unique lines", () => {
    expect(cleanBudget([{ categoryId: "exp-admin", amountCents: 1000.4 }, { categoryId: "exp-admin", amountCents: 5 }, { categoryId: "zzz", amountCents: 1 }, { categoryId: "exp-travel", amountCents: -1 }, { categoryId: "inc-grants", amountCents: 0 }])).toEqual([{ categoryId: "exp-admin", amountCents: 1000 }]);
    expect(cleanBudget("x")).toEqual([]);
  });
});
