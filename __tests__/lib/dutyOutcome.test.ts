import { describe, expect, it } from "vitest";
import { dutyOutcome } from "@/lib/member/umpireSelfService";

const now = new Date("2026-06-10T00:00:00Z");
const at = (h: number) => new Date(now.getTime() + h * 3600_000).toISOString();

describe("dutyOutcome", () => {
  it("is upcoming for a future match", () => expect(dutyOutcome({ scheduledStart: at(48) }, now)).toBe("upcoming"));
  it("shows a cancelled match as cancelled even if accepted", () => expect(dutyOutcome({ fixtureStatus: "cancelled", allocationStatus: "accepted", scheduledStart: at(48) }, now)).toBe("cancelled"));
  it("shows a declined duty as declined", () => expect(dutyOutcome({ allocationStatus: "declined", scheduledStart: at(48) }, now)).toBe("declined"));
  it("marks a no-show ahead of completed", () => expect(dutyOutcome({ attendance: "no_show", fixtureStatus: "completed" }, now)).toBe("no_show"));
  it("completes when attended or the match is finished", () => {
    expect(dutyOutcome({ attendance: "attended", scheduledStart: at(-48) }, now)).toBe("completed");
    expect(dutyOutcome({ fixtureStatus: "completed", scheduledStart: at(-48) }, now)).toBe("completed");
  });
  it("flags a played match nobody has confirmed", () => expect(dutyOutcome({ allocationStatus: "accepted", scheduledStart: at(-48) }, now)).toBe("past_unconfirmed"));
  it("keeps a match just started in upcoming for six hours", () => expect(dutyOutcome({ scheduledStart: at(-3) }, now)).toBe("upcoming"));
});
