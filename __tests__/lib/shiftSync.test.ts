import { describe, expect, it } from "vitest";
import { diffShifts, type ExistingShift } from "@/lib/volunteers/sync";
import { planShifts } from "@/lib/volunteers/plan";
import { buildShiftChangedEmail } from "@/lib/email/templates/shiftChanged";

const T = [{ kind: "ground_setup" as const, enabled: true, slots: 1 }, { kind: "canteen" as const, enabled: true, slots: 1 }, { kind: "scoring" as const, enabled: true, slots: 1 }];
// 8:00 and 9:30 Brisbane on Sat 6 March 2027 = 22:00Z Fri and 23:30Z Fri
const f1 = { fixtureId: "F1", startsAt: "2027-03-05T22:00:00.000Z", venue: "Perry Park", label: "A v B" };
const f2 = { fixtureId: "F2", startsAt: "2027-03-05T23:30:00.000Z", venue: "Perry Park", label: "C v D" };
const asExisting = (p: ReturnType<typeof planShifts>): ExistingShift[] => p.map((x, i) => ({ shiftId: `S${i}`, autoKey: x.autoKey, kind: x.kind, label: x.label, date: x.date, startTime: x.startTime, endTime: x.endTime, location: x.location }));

describe("shift sync", () => {
  const original = planShifts([f1, f2], T);
  const existing = asExisting(original);
  const keys = new Set(existing.map((e) => e.autoKey));

  it("finds nothing to do when the fixtures haven't changed", () => {
    const d = diffShifts(existing, planShifts([f1, f2], T), keys, "2027-03-01");
    expect(d.moved).toEqual([]); expect(d.cancelled).toEqual([]); expect(d.missing).toEqual([]);
  });
  it("moves a match's scoring shift and the day's canteen when a match changes time", () => {
    const later = { ...f2, startsAt: "2027-03-06T00:30:00.000Z" }; // 10:30
    const d = diffShifts(existing, planShifts([f1, later], T), keys, "2027-03-01");
    expect(d.moved.map((m) => m.shift.autoKey).sort()).toEqual(["auto:canteen:2027-03-06", "auto:scoring:F2"]);
    expect(d.moved.find((m) => m.shift.autoKey === "auto:scoring:F2")!.to.startTime).toBe("10:20");
  });
  it("cancels a match's shift when it is called off, and the whole day's when none are left", () => {
    expect(diffShifts(existing, planShifts([f1], T), keys, "2027-03-01").cancelled.map((s) => s.autoKey)).toEqual(["auto:scoring:F2"]);
    expect(diffShifts(existing, planShifts([], T), keys, "2027-03-01").cancelled).toHaveLength(existing.length);
  });
  it("moves the match's own shift to the new day, and reports the new day's shifts as missing", () => {
    const d = diffShifts(existing, planShifts([f1, { ...f2, startsAt: "2027-03-12T22:00:00.000Z" }], T), keys, "2027-03-01");
    expect(d.moved.find((m) => m.shift.autoKey === "auto:scoring:F2")!.to.date).toBe("2027-03-13");
    expect(d.missing.map((p) => p.autoKey)).toContain("auto:canteen:2027-03-13");
  });
  it("leaves past and hand-made shifts alone", () => {
    const past = diffShifts(existing, planShifts([], T), keys, "2027-04-01");
    expect(past.cancelled).toEqual([]);
    expect(diffShifts([{ ...existing[0], autoKey: "" }], [], new Set(), "2027-03-01").cancelled).toEqual([]);
  });
  it("writes the email in plain words and escapes names", () => {
    const m = buildShiftChangedEmail({ name: "<b>Sam</b>", clubName: "CHC", label: "Canteen", kind: "moved", was: "Sat, 8:00", now: "Sat, 10:00", location: "Perry Park" });
    expect(m.html).not.toContain("<b>Sam</b>"); expect(m.text).toContain("Now: Sat, 10:00 at Perry Park");
    expect(buildShiftChangedEmail({ name: "", clubName: "CHC", label: "Scoring", kind: "cancelled", was: "Sat" }).subject).toMatch(/cancelled/i);
  });
});
