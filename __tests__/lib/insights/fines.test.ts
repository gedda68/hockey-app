import { describe, expect, it } from "vitest";
import { finesReport, type FineInvoice } from "@/lib/insights/fines";

const f = (id: string, o: Partial<FineInvoice> = {}): FineInvoice => ({ invoiceId: id, issuerAssociationId: "bha", billedAssociationId: "qha", amountCents: 10000, status: "issued", issuedAt: "2027-02-01T00:00:00Z", remindersSent: 0, ...o });
const R = { from: "2027-01-01", to: "2027-03-31", assocId: "bha" };

describe("fines report", () => {
  const r = finesReport({ ...R, invoices: [
    f("a", { status: "paid", paidAt: "2027-02-05T00:00:00Z" }),
    f("b", { status: "paid", paidAt: "2027-02-25T00:00:00Z", remindersSent: 1, reminderHistory: [{ n: 1, at: "2027-02-15T00:00:00Z" }] }),
    f("c", { remindersSent: 3, amountCents: 20000, reminderHistory: [{ n: 1, at: "2027-02-15T00:00:00Z" }, { n: 2, at: "2027-03-01T00:00:00Z" }, { n: 3, at: "2027-03-15T00:00:00Z" }] }),
    f("d", { status: "waived" }),
    f("e", { issuedAt: "2026-11-01T00:00:00Z" }),
    f("g", { issuerAssociationId: "qha", billedAssociationId: "bha", status: "paid", paidAt: "2027-02-03T00:00:00Z", amountCents: 5000 }),
  ] });
  it("counts fines issued in the period by outcome", () => {
    expect(r.issued).toMatchObject({ total: 4, paid: 2, waived: 1, open: 1, paidCents: 20000, openCents: 20000, paidPct: 50 });
  });
  it("averages the days taken to pay", () => expect(r.issued.avgDaysToPay).toBe(14));
  it("groups by the reminders each had", () => {
    expect(r.issued.byReminders.map((b) => [b.sent, b.fines, b.paid, b.open])).toEqual([[0, 2, 1, 0], [1, 1, 1, 0], [3, 1, 0, 1]]);
  });
  it("measures each reminder from its own date", () => {
    expect(r.issued.perReminder).toEqual([{ n: 1, sent: 2, paidWithinWeek: 0, open: 1, weekPct: 0 }, { n: 2, sent: 1, paidWithinWeek: 0, open: 1, weekPct: 0 }, { n: 3, sent: 1, paidWithinWeek: 0, open: 1, weekPct: 0 }]);
  });
  it("shows fines billed to this association separately", () => expect(r.billed).toMatchObject({ total: 1, paid: 1, paidCents: 5000 }));
  it("handles no fines", () => expect(finesReport({ ...R, invoices: [] }).issued.total).toBe(0));
});
