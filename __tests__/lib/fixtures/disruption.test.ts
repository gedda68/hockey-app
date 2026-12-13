import { describe, expect, it } from "vitest";
import { brisbaneDay, classifyChange, closureTargets, noticeText } from "@/lib/fixtures/disruption";

const t1 = "2026-06-20T01:00:00Z", t2 = "2026-06-21T01:00:00Z";
describe("what changed", () => {
  it("names postponed, cancelled, back on, moved and venue changes", () => {
    expect(classifyChange({ status: "scheduled" }, { status: "postponed" })).toBe("postponed");
    expect(classifyChange({ status: "scheduled" }, { status: "cancelled" })).toBe("cancelled");
    expect(classifyChange({ status: "postponed" }, { status: "scheduled" })).toBe("reinstated");
    expect(classifyChange({ status: "scheduled", scheduledStart: t1 }, { status: "scheduled", scheduledStart: t2 })).toBe("rescheduled");
    expect(classifyChange({ status: "scheduled", scheduledStart: t1, venueName: "A" }, { status: "scheduled", scheduledStart: t1, venueName: "B" })).toBe("venue_changed");
  });
  it("says nothing when nothing they need to know changed", () => {
    expect(classifyChange({ status: "scheduled", scheduledStart: t1 }, { status: "scheduled", scheduledStart: t1 })).toBeNull();
    expect(classifyChange({ status: "postponed" }, { status: "postponed" })).toBeNull();
    expect(classifyChange({ status: "scheduled" }, { status: "completed" })).toBeNull();
    expect(classifyChange({ status: "scheduled", scheduledStart: t1 }, { status: "postponed", scheduledStart: t2 })).toBe("postponed");
    expect(classifyChange({}, { status: "scheduled" })).toBeNull();
  });
});

describe("the notices", () => {
  const c = { home: "Alpha", away: "Beta", round: 4, before: { scheduledStart: t1 }, after: { scheduledStart: t2, venueName: "Hockey World" }, reason: "lightning" as const };
  it("speaks to each kind of person in their own terms", () => {
    expect(noticeText("postponed", c, "player").message).toMatch(/^Your match Alpha v Beta \(round 4\)/);
    expect(noticeText("postponed", c, "guardian", "Sam").message).toMatch(/^Sam's match/);
    expect(noticeText("postponed", c, "official").message).toMatch(/^A match you are appointed to/);
    expect(noticeText("postponed", c, "follower").message).toMatch(/^A match for a team you follow/);
  });
  it("gives the reason and the new time", () => {
    expect(noticeText("postponed", c, "player").message).toContain("lightning");
    expect(noticeText("rescheduled", c, "player").message).toContain("Hockey World");
    expect(noticeText("cancelled", { ...c, note: "Bring your gear to the next game." }, "player").message).toContain("Bring your gear");
    expect(noticeText("reinstated", c, "player").title).toBe("Match back on");
  });
});

describe("a weather closure", () => {
  it("uses Brisbane days", () => {
    expect(brisbaneDay("2026-06-20")).toEqual({ from: Date.parse("2026-06-19T14:00:00Z"), to: Date.parse("2026-06-20T14:00:00Z") });
    expect(brisbaneDay("20/06/2026")).toBeNull();
  });
  const fx = [
    { fixtureId: "a", status: "scheduled", scheduledStart: "2026-06-20T00:00:00Z", venueName: "Hockey World" },   // 10am Brisbane
    { fixtureId: "b", status: "scheduled", scheduledStart: "2026-06-20T03:00:00Z", venueName: "Other Ground" },
    { fixtureId: "c", status: "in_progress", scheduledStart: "2026-06-20T01:00:00Z", venueName: "Hockey World" },
    { fixtureId: "d", status: "completed", scheduledStart: "2026-06-20T01:00:00Z", venueName: "Hockey World" },
    { fixtureId: "e", status: "scheduled", scheduledStart: "2026-06-21T00:00:00Z", venueName: "Hockey World" },   // next day
    { fixtureId: "f", status: "postponed", scheduledStart: "2026-06-20T02:00:00Z", venueName: "Hockey World" },
    { fixtureId: "g", scheduledStart: "2026-06-20T04:00:00Z", venueName: "hockey world" },
  ];
  it("covers matches not yet started on that day, at that ground when named", () => {
    expect(closureTargets(fx, { day: "2026-06-20", action: "postponed" }).map((x) => x.fixtureId)).toEqual(["a", "b", "g"]);
    expect(closureTargets(fx, { day: "2026-06-20", venueName: "Hockey World", action: "cancelled" }).map((x) => x.fixtureId)).toEqual(["a", "g"]);
  });
  it("reinstating picks up only the postponed ones", () => {
    expect(closureTargets(fx, { day: "2026-06-20", action: "reinstate" }).map((x) => x.fixtureId)).toEqual(["f"]);
  });
  it("a bad date covers nothing", () => {
    expect(closureTargets(fx, { day: "nope", action: "postponed" })).toEqual([]);
  });
});
