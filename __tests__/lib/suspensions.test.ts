import { describe, it, expect } from "vitest";
import { suspensionCovering, validDecision, type TeamSuspension } from "@/lib/competitions/suspensions";

const games: TeamSuspension = { suspensionId: "s1", teamId: "t1", unit: "games", length: 2, startsAt: "2026-07-10T00:00:00Z", reason: "x", decidedAt: "2026-07-10T00:00:00Z" };
const fx = [
  { fixtureId: "a", scheduledStart: "2026-07-09T09:00:00Z" },
  { fixtureId: "b", scheduledStart: "2026-07-11T09:00:00Z" },
  { fixtureId: "c", scheduledStart: "2026-07-12T09:00:00Z" },
  { fixtureId: "d", scheduledStart: "2026-07-13T09:00:00Z" },
];
describe("suspensionCovering", () => {
  it("covers the next N games after the decision, not earlier or later ones", () => {
    const cover = (id: string) => !!suspensionCovering([games], "t1", fx.find((f) => f.fixtureId === id)!, fx);
    expect([cover("a"), cover("b"), cover("c"), cover("d")]).toEqual([false, true, true, false]);
  });
  it("covers a number of days from the start", () => {
    const s: TeamSuspension = { ...games, unit: "days", length: 2 };
    const cover = (id: string) => !!suspensionCovering([s], "t1", fx.find((f) => f.fixtureId === id)!, fx);
    expect([cover("b"), cover("c"), cover("d")]).toEqual([true, false, false]);
  });
  it("ignores other teams", () => {
    expect(suspensionCovering([games], "t2", fx[1], fx)).toBeNull();
  });
});

describe("validDecision", () => {
  const teams = ["t1"];
  const base = { reason: "Failed to supply umpires", attendees: "Tournament director and two others" };
  it("accepts no further action with a reason and who decided", () => {
    expect(validDecision({ ...base, outcome: "no_further_action" }, teams).ok).toBe(true);
  });
  it("needs a reason and who decided", () => {
    expect(validDecision({ outcome: "no_further_action", attendees: "x" }, teams).ok).toBe(false);
    expect(validDecision({ outcome: "no_further_action", reason: "ok reason" }, teams).ok).toBe(false);
  });
  it("needs length and team for a suspension, an amount for a fine", () => {
    expect(validDecision({ ...base, outcome: "suspension", teamId: "t1", unit: "games", length: 2 }, teams).ok).toBe(true);
    expect(validDecision({ ...base, outcome: "suspension", teamId: "t1", unit: "weeks", length: 2 }, teams).ok).toBe(false);
    expect(validDecision({ ...base, outcome: "suspension", teamId: "zz", unit: "games", length: 2 }, teams).ok).toBe(false);
    expect(validDecision({ ...base, outcome: "fine", fineCents: 0 }, teams).ok).toBe(false);
    expect(validDecision({ ...base, outcome: "suspension_and_fine", teamId: "t1", unit: "days", length: 1, fineCents: 5000 }, teams).ok).toBe(true);
  });
});
