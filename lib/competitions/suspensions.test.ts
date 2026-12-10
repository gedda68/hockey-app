import { describe, it, expect } from "vitest";
import { suspendedSideOf } from "./suspensions";
describe("suspendedSideOf", () => {
  const sus = [{ suspensionId: "s", teamId: "B", unit: "games" as const, length: 1, startsAt: "2026-07-01T00:00:00Z", reason: "r", decidedAt: "x" }];
  const fx = [{ fixtureId: "f1", scheduledStart: "2026-07-02T09:00:00Z" }, { fixtureId: "f2", scheduledStart: "2026-07-03T09:00:00Z" }];
  it("finds the suspended side among the two teams", async () => {
    const load = async () => fx;
    expect((await suspendedSideOf(sus, fx[0], ["A", "B"], load))?.teamId).toBe("B");
    expect(await suspendedSideOf(sus, fx[1], ["A", "B"], load)).toBeNull();
    expect(await suspendedSideOf(sus, fx[0], ["A", "C"], load)).toBeNull();
    expect(await suspendedSideOf(undefined, fx[0], ["B"], load)).toBeNull();
  });
});
