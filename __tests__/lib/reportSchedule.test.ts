import { describe, expect, it } from "vitest";
import { brisbaneDay, isDue, periodOf, reportEmail, ScheduleInput, splitEmails } from "@/lib/insights/schedule";

const d = (s: string) => new Date(s);

describe("scheduled report emails", () => {
  it("uses Brisbane's day, not UTC's", () => {
    expect(brisbaneDay(d("2027-03-07T20:00:00Z"))).toBe("2027-03-08"); // 6am Monday in Brisbane
  });
  it("finds the period: Monday for weekly, the 1st for monthly", () => {
    expect(periodOf("weekly", d("2027-03-10T00:00:00Z"))).toEqual({ key: "w:2027-03-08", start: "2027-03-08" });
    expect(periodOf("monthly", d("2027-03-10T00:00:00Z"))).toEqual({ key: "m:2027-03", start: "2027-03-01" });
  });
  it("starts a new schedule with the next period, not at once", () => {
    const s = { frequency: "weekly" as const, createdAt: "2027-03-10T02:00:00Z" }; // made on a Wednesday
    expect(isDue(s, d("2027-03-10T11:00:00Z")).due).toBe(false);
    expect(isDue(s, d("2027-03-14T11:00:00Z")).due).toBe(false);
    expect(isDue(s, d("2027-03-14T21:00:00Z")).due).toBe(true); // Monday morning in Brisbane
  });
  it("sends once per period, and makes up a missed day", () => {
    const s = { frequency: "monthly" as const, createdAt: "2027-01-05T00:00:00Z", lastRunKey: "m:2027-03" };
    expect(isDue(s, d("2027-03-15T00:00:00Z")).due).toBe(false);
    expect(isDue({ ...s, lastRunKey: "m:2027-02" }, d("2027-03-15T00:00:00Z")).due).toBe(true);
    expect(isDue({ ...s, active: false, lastRunKey: undefined }, d("2027-03-15T00:00:00Z")).due).toBe(false);
  });
  it("only accepts reports that are safe to share, with clean addresses", () => {
    expect(ScheduleInput.safeParse({ kind: "leaving", frequency: "weekly", recipients: ["a@b.co"] }).success).toBe(false);
    const ok = ScheduleInput.parse({ kind: "counts", frequency: "weekly", recipients: ["A@B.co"] });
    expect(ok.recipients).toEqual(["a@b.co"]);
    expect(ok.linkDays).toBe(14);
    expect(ScheduleInput.safeParse({ kind: "counts", frequency: "weekly", recipients: [] }).success).toBe(false);
    expect(ScheduleInput.safeParse({ kind: "counts", frequency: "weekly", recipients: Array.from({ length: 11 }, (_, i) => `a${i}@b.co`) }).success).toBe(false);
    expect(splitEmails("a@b.co, c@d.co\nA@B.CO;")).toEqual(["a@b.co", "c@d.co"]);
  });
  it("makes an email with the link and expiry, escaping names", () => {
    const m = reportEmail({ title: "Counts <x>", organisation: "Chargers & Co", link: "https://app.test/shared/abc", expiresAt: "2027-03-31T00:00:00Z", frequency: "monthly" });
    expect(m.html).toContain("https://app.test/shared/abc");
    expect(m.html).toContain("Counts &lt;x&gt;");
    expect(m.text).toContain("31 March 2027");
  });
});
