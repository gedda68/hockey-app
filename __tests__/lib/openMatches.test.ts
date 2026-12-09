import { describe, expect, it } from "vitest";
import { alreadyOn, filledSlots, openSlots } from "@/lib/officiating/openMatches";

describe("open slots", () => {
  const u = (umpireId: string, extra: Record<string, unknown> = {}) => ({ umpireId, umpireType: "Match Umpire", ...extra });
  it("counts an unallocated match as fully open", () => {
    expect(openSlots(undefined)).toBe(2);
    expect(openSlots([])).toBe(2);
  });
  it("counts allocated and accepted officials as filling a slot", () => {
    expect(openSlots([u("a")])).toBe(1);
    expect(openSlots([u("a"), u("b", { allocationStatus: "accepted" })])).toBe(0);
  });
  it("reopens the slot when someone declines and ignores standby", () => {
    expect(openSlots([u("a"), u("b", { allocationStatus: "declined" })])).toBe(1);
    expect(filledSlots([u("a"), u("b", { isStandby: true })])).toBe(1);
  });
  it("uses the association's own number of umpires per match", () => {
    expect(openSlots([u("a")], 3)).toBe(2);
    expect(openSlots([u("a"), u("b"), u("c"), u("d")], 3)).toBe(0);
  });
  it("knows when someone is already on the match, under any of their ids", () => {
    expect(alreadyOn([u("U123")], new Set(["m1", "U123"]))).toBe(true);
    expect(alreadyOn([u("x")], new Set(["m1"]))).toBe(false);
  });
});
