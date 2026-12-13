import { describe, expect, it } from "vitest";
import { officiatingStats } from "@/lib/members/officiatingStats";

const NOW = new Date("2026-12-14T00:00:00Z");
const duty = (o: Record<string, unknown>) => ({ fixtureId: "f", seasonCompetitionId: "sc", owningAssociationId: "a", slotIndex: 0, umpireType: "field", umpireId: "u", ...o }) as never;

describe("officiatingStats", () => {
  it("is empty for someone who has never officiated", () => {
    const v = officiatingStats([], [], NOW);
    expect(v.hasAny).toBe(false);
    expect(v.season).toEqual({ umpired: 0, technical: 0, noShows: 0 });
  });
  it("counts completed matches for the season and all time", () => {
    const v = officiatingStats([
      duty({ fixtureStatus: "completed", scheduledStart: "2026-06-01T01:00:00Z" }),
      duty({ fixtureStatus: "completed", scheduledStart: "2025-06-01T01:00:00Z" }),
      duty({ attendance: "attended", scheduledStart: "2024-06-01T01:00:00Z" }),
      duty({ attendance: "no_show", scheduledStart: "2026-05-01T01:00:00Z" }),
      duty({ fixtureStatus: "cancelled", scheduledStart: "2026-05-08T01:00:00Z" }),
      duty({ allocationStatus: "declined", scheduledStart: "2026-05-15T01:00:00Z" }),
    ], [], NOW);
    expect(v.season.umpired).toBe(1);
    expect(v.allTime.umpired).toBe(3);
    expect(v.allTime.noShows).toBe(1);
    expect(v.season.noShows).toBe(1);
  });
  it("counts what is ahead and what awaits a reply", () => {
    const v = officiatingStats([
      duty({ allocationStatus: "offered", scheduledStart: "2026-12-20T01:00:00Z" }),
      duty({ allocationStatus: "accepted", scheduledStart: "2026-12-27T01:00:00Z" }),
    ], [{ status: "assigned" }], NOW);
    expect(v.upcoming).toBe(2);
    expect(v.awaitingReply).toBe(1);
    expect(v.technicalAwaitingReply).toBe(1);
  });
  it("counts accepted technical roles and ranks them", () => {
    const v = officiatingStats([], [
      { status: "accepted", dateAllocated: "2026-03-01T00:00:00Z", roleLabel: "Scorer" },
      { status: "accepted", dateAllocated: "2025-03-01T00:00:00Z", roleLabel: "Scorer" },
      { status: "accepted", dateAllocated: "2025-03-01T00:00:00Z", roleLabel: "Timekeeper" },
      { status: "declined", dateAllocated: "2026-03-01T00:00:00Z", roleLabel: "Scorer" },
    ], NOW);
    expect(v.allTime.technical).toBe(3);
    expect(v.season.technical).toBe(1);
    expect(v.roles[0]).toEqual({ label: "Scorer", count: 2 });
    expect(v.hasAny).toBe(true);
  });
  it("ignores standby slots that were never used", () => {
    expect(officiatingStats([duty({ isStandby: true, fixtureStatus: "completed", scheduledStart: "2026-06-01T01:00:00Z" })], [], NOW).allTime.umpired).toBe(0);
  });
});
