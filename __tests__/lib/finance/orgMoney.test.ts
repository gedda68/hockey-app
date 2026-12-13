import { describe, expect, it } from "vitest";
import { byOrganisation, invoiceAmount, isOverdue, orgMoney, type InvoiceLike } from "@/lib/finance/orgMoney";

const TODAY = "2026-12-14";
const aff = (o: Partial<InvoiceLike> = {}): InvoiceLike => ({ invoiceId: "i1", kind: "affiliation", status: "issued", issuerAssociationId: "state", billedClubId: "c1", baseCents: 450000, amountCents: 450000, dueDate: "2026-06-30", description: "2026 affiliation", ...o });
const fine = (o: Partial<InvoiceLike> = {}): InvoiceLike => ({ invoiceId: "f1", kind: "fine", status: "issued", issuerAssociationId: "state", billedAssociationId: "region", amountCents: 20000, issuedAt: "2026-12-10T00:00:00Z", ...o });

describe("orgMoney", () => {
  it("adds the late surcharge to an overdue affiliation fee (10% after the grace week)", () => {
    expect(invoiceAmount(aff(), TODAY)).toBe(495000);
    expect(invoiceAmount(aff({ dueDate: "2027-06-30" }), TODAY)).toBe(450000);
    expect(isOverdue(aff(), TODAY)).toBe(true);
    expect(isOverdue(aff({ dueDate: "2027-06-30" }), TODAY)).toBe(false);
  });
  it("treats a fine as overdue once 14 days old", () => {
    expect(isOverdue(fine(), TODAY)).toBe(false);
    expect(isOverdue(fine({ issuedAt: "2026-11-20T00:00:00Z" }), TODAY)).toBe(true);
  });
  it("shows an association what clubs and associations owe it", () => {
    const m = orgMoney([aff(), fine()], { type: "association", id: "state" }, TODAY);
    expect(m.owedToYou.totalCents).toBe(495000 + 20000);
    expect(m.owedToYou.overdueCents).toBe(495000);
    expect(m.owedToYou.count).toBe(2);
    expect(m.youOwe.count).toBe(0);
    expect(m.owedToYou.lines[0].otherId).toBe("c1");
  });
  it("shows the fined association what it owes", () => {
    const m = orgMoney([fine()], { type: "association", id: "region" }, TODAY);
    expect(m.youOwe.totalCents).toBe(20000);
    expect(m.youOwe.lines[0]).toMatchObject({ otherId: "state", otherType: "association" });
    expect(m.owedToYou.count).toBe(0);
  });
  it("shows a club what it owes, matching on any of its references", () => {
    const m = orgMoney([aff({ billedClubId: "chc-slug" }), aff({ invoiceId: "i2", billedClubId: "other" })], { type: "club", id: "c1", refs: ["chc-slug"] }, TODAY);
    expect(m.youOwe.count).toBe(1);
    expect(m.owedToYou.count).toBe(0);
  });
  it("ignores paid and waived invoices and fines an association issued to itself", () => {
    const m = orgMoney([aff({ status: "paid" }), aff({ invoiceId: "i3", status: "waived" }), fine({ billedAssociationId: "state" })], { type: "association", id: "state" }, TODAY);
    expect(m.owedToYou.count + m.youOwe.count).toBe(0);
  });
  it("groups by organisation, worst first", () => {
    const m = orgMoney([aff(), aff({ invoiceId: "i4", billedClubId: "c2", dueDate: "2027-06-30" }), aff({ invoiceId: "i5", billedClubId: "c2", dueDate: "2027-06-30" })], { type: "association", id: "state" }, TODAY);
    const g = byOrganisation(m.owedToYou.lines, new Map([["c1", "Eagles"], ["c2", "Hawks"]]));
    expect(g.map((x) => [x.name, x.count, x.overdueCents])).toEqual([["Eagles", 1, 495000], ["Hawks", 2, 0]]);
  });
});
