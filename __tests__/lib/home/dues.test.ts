import { describe, expect, it } from "vitest";
import { upcomingDues } from "@/lib/home/dues";

const TODAY = "2026-12-14";
const pay = (o: Record<string, unknown> = {}) => ({ paymentId: "p1", amountCents: 10000, status: "pending", createdAt: "2026-12-01T00:00:00Z", ...o });

describe("upcomingDues", () => {
  it("uses the charge's own due date and flags overdue", () => {
    const v = upcomingDues([pay({ dueDate: "2026-12-10" }), pay({ paymentId: "p2", dueDate: "2026-12-18", amountCents: 5000 })], [], TODAY, 30);
    expect(v.rows.map((r) => [r.key, r.inDays, r.overdue])).toEqual([["pay:p1", -4, true], ["pay:p2", 4, false]]);
    expect(v.overdueCents).toBe(10000);
    expect(v.nextSevenDaysCents).toBe(5000);
    expect(v.totalCents).toBe(15000);
  });
  it("falls back to the club's payment terms", () => {
    const v = upcomingDues([pay()], [], TODAY, 30);
    expect(v.rows[0].dueDate).toBe("2026-12-31");
    expect(v.rows[0].inDays).toBe(17);
  });
  it("ignores paid charges and charges already on a plan", () => {
    expect(upcomingDues([pay({ status: "paid" }), pay({ paymentId: "p3", onPlanId: "pl1" })], [], TODAY, 30).rows).toEqual([]);
  });
  it("lists unpaid instalments of active plans only", () => {
    const plan = { planId: "pl1", status: "active", instalments: [{ n: 1, dueDate: "2026-12-01", amountCents: 2500, status: "paid" }, { n: 2, dueDate: "2026-12-15", amountCents: 2500, status: "due" }, { n: 3, dueDate: "2027-01-15", amountCents: 2500, status: "due" }] };
    const v = upcomingDues([], [plan, { ...plan, planId: "pl2", status: "completed" }], TODAY, 30);
    expect(v.rows.map((r) => r.label)).toEqual(["Payment plan, instalment 2 of 3", "Payment plan, instalment 3 of 3"]);
    expect(v.rows[0].inDays).toBe(1);
    expect(v.nextSevenDaysCents).toBe(2500);
  });
  it("caps the list but not the totals", () => {
    const many = Array.from({ length: 12 }, (_, i) => pay({ paymentId: `x${i}`, dueDate: "2026-12-20" }));
    const v = upcomingDues(many, [], TODAY, 30, 5);
    expect(v.rows).toHaveLength(5);
    expect(v.totalCents).toBe(120000);
  });
});
