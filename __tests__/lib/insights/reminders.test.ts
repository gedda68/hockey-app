import { describe, expect, it } from "vitest";
import { outcomeOf, reminderReport, type ReminderItem } from "@/lib/insights/reminders";

const it_ = (key: string, stages: number[], lastSentAt: string, paidAt: string | null, amountCents = 10000): ReminderItem => ({ key, stages, lastSentAt, paidAt, amountCents });
const R = { from: "2027-01-01", to: "2027-03-31" };

describe("reminder outcomes", () => {
  it("sorts each item by when it was paid against the last reminder", () => {
    expect(outcomeOf({ lastSentAt: "2027-02-01T00:00:00Z", paidAt: null })).toBe("unpaid");
    expect(outcomeOf({ lastSentAt: "2027-02-01T00:00:00Z", paidAt: "2027-02-03T00:00:00Z" })).toBe("within");
    expect(outcomeOf({ lastSentAt: "2027-02-01T00:00:00Z", paidAt: "2027-02-08T00:00:00Z" })).toBe("within");
    expect(outcomeOf({ lastSentAt: "2027-02-01T00:00:00Z", paidAt: "2027-02-20T00:00:00Z" })).toBe("later");
    expect(outcomeOf({ lastSentAt: "2027-02-01T00:00:00Z", paidAt: "2027-01-30T00:00:00Z" })).toBe("before");
  });
});

describe("reminder report", () => {
  const items = [
    it_("pay:1", [1], "2027-01-10T01:00:00Z", "2027-01-12T00:00:00Z", 5000),
    it_("pay:2", [1, 7], "2027-02-05T01:00:00Z", "2027-02-25T00:00:00Z", 7000),
    it_("pay:3", [1, 7, 14], "2027-02-20T01:00:00Z", null, 9000),
    it_("inst:p:1", [1], "2027-02-21T01:00:00Z", "2027-02-20T00:00:00Z", 2000),
    it_("pay:4", [1], "2026-12-01T01:00:00Z", null, 4000),
  ];
  const r = reminderReport({ ...R, items });
  it("only counts reminders last sent in the period", () => expect(r.totals.reminded).toBe(4));
  it("counts paid, paid within a week, and unpaid", () => {
    expect(r.totals).toMatchObject({ paid: 3, paidWithinWeek: 1, stillUnpaid: 1, weekPct: 25, paidPct: 75 });
  });
  it("only counts money as recovered when paid after the last reminder", () => {
    expect(r.totals.recoveredCents).toBe(12000);
    expect(r.totals.outstandingCents).toBe(9000);
  });
  it("groups by the last reminder reached", () => {
    expect(r.byStage.map((s) => [s.stage, s.reminded])).toEqual([[1, 2], [7, 1], [14, 1]]);
    expect(r.byStage[0]).toMatchObject({ paidWithinWeek: 1, paidLater: 1 });
  });
  it("compares each reminder on its own when dates were recorded", () => {
    const rep = reminderReport({ ...R, items: [
      { ...it_("pay:1", [1, 7], "2027-02-08T00:00:00Z", "2027-02-10T00:00:00Z"), history: [{ stage: 1, at: "2027-02-01T00:00:00Z" }, { stage: 7, at: "2027-02-08T00:00:00Z" }] },
      { ...it_("pay:2", [1], "2027-02-01T00:00:00Z", null), history: [{ stage: 1, at: "2027-02-01T00:00:00Z" }] },
      it_("pay:3", [1], "2027-02-01T00:00:00Z", "2027-02-02T00:00:00Z"),
    ] });
    expect(rep.perReminder).toEqual([
      { stage: 1, label: "1 day overdue", sent: 2, paidWithinWeek: 0, stillUnpaid: 1, weekPct: 0 },
      { stage: 7, label: "7 days overdue", sent: 1, paidWithinWeek: 1, stillUnpaid: 0, weekPct: 100 },
    ]);
  });
  it("handles nothing sent", () => {
    const e = reminderReport({ ...R, items: [] });
    expect(e.totals.reminded).toBe(0); expect(e.totals.weekPct).toBeNull(); expect(e.byStage).toEqual([]);
  });
});
