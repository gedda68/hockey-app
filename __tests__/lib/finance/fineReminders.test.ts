import { describe, expect, it } from "vitest";
import { reminderDue, reminderText } from "@/lib/finance/fineReminders";

const at = (d: number) => new Date(Date.parse("2027-01-01T00:00:00Z") + d * 86_400_000);
const inv = (o: object = {}) => ({ kind: "fine", status: "issued", issuedAt: "2027-01-01T00:00:00Z", ...o });

describe("fine reminders", () => {
  it("waits 14 days, then 28, then 42", () => {
    expect(reminderDue(inv(), at(13))).toBeNull();
    expect(reminderDue(inv(), at(14))).toBe(1);
    expect(reminderDue(inv({ remindersSent: 1 }), at(20))).toBeNull();
    expect(reminderDue(inv({ remindersSent: 1 }), at(28))).toBe(2);
    expect(reminderDue(inv({ remindersSent: 2 }), at(42))).toBe(3);
  });
  it("sends one reminder at a time even when long overdue", () => {
    expect(reminderDue(inv(), at(100))).toBe(1);
  });
  it("stops after three and for fines that are paid or waived", () => {
    expect(reminderDue(inv({ remindersSent: 3 }), at(200))).toBeNull();
    expect(reminderDue(inv({ status: "paid" }), at(50))).toBeNull();
    expect(reminderDue(inv({ status: "waived" }), at(50))).toBeNull();
    expect(reminderDue({ ...inv(), kind: "other" }, at(50))).toBeNull();
  });
  it("marks the third as final", () => {
    const t = reminderText({ ...inv(), amountCents: 25000, description: "Late withdrawal" }, 3, at(42));
    expect(t.final).toBe(true);
    expect(t.title).toContain("Final reminder");
    expect(t.title).toContain("$250.00");
    expect(reminderText(inv(), 1, at(14)).final).toBe(false);
  });
});
