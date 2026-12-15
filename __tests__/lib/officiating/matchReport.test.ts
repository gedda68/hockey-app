import { describe, expect, it } from "vitest";
import { MatchReportBodySchema, reportDueFrom, reportProblem, reportState, summarise } from "@/lib/officiating/matchReport";

const START = "2026-12-12T01:00:00.000Z";
const at = (mins: number) => new Date(START).getTime() + mins * 60_000;

describe("umpire match reports", () => {
  it("is due 90 minutes after the start, and not before", () => {
    expect(reportDueFrom(START)).toBe(at(90));
    expect(reportDueFrom(null)).toBeNull();
    expect(reportState({ scheduledStart: START, now: at(89) })).toBe("not_yet");
    expect(reportState({ scheduledStart: START, now: at(90) })).toBe("due");
    expect(reportState({ scheduledStart: null, now: at(500) })).toBe("not_yet");
  });

  it("shows a saved draft or handed-in report whatever the time", () => {
    expect(reportState({ scheduledStart: START, report: { status: "draft" }, now: at(10) })).toBe("draft");
    expect(reportState({ scheduledStart: START, report: { status: "submitted" }, now: at(500) })).toBe("submitted");
  });

  it("needs the basics before it can be handed in", () => {
    const ok = { startedOnTime: true, lateStartMinutes: null, pitch: "good" as const, scoreAgrees: true, scoreNote: null };
    expect(reportProblem(ok)).toBeNull();
    expect(reportProblem({ ...ok, startedOnTime: null })).toMatch(/on time/);
    expect(reportProblem({ ...ok, startedOnTime: false })).toMatch(/minutes late/);
    expect(reportProblem({ ...ok, startedOnTime: false, lateStartMinutes: 12 })).toBeNull();
    expect(reportProblem({ ...ok, pitch: null })).toMatch(/pitch/);
    expect(reportProblem({ ...ok, scoreAgrees: false })).toMatch(/what the score was/);
  });

  it("keeps incidents short and to known kinds", () => {
    const base = { fixtureId: "f", seasonCompetitionId: "s" };
    expect(MatchReportBodySchema.safeParse({ ...base, incidents: [{ kind: "injury", description: "Player hit on the foot" }] }).success).toBe(true);
    expect(MatchReportBodySchema.safeParse({ ...base, incidents: [{ kind: "nonsense", description: "x y z" }] }).success).toBe(false);
    expect(MatchReportBodySchema.safeParse({ ...base, incidents: [{ kind: "injury", description: "ab" }] }).success).toBe(false);
    expect(MatchReportBodySchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  it("counts reports by state", () => {
    expect(summarise(["due", "due", "draft", "submitted", "not_yet"])).toEqual({ due: 2, draft: 1, submitted: 1, notYet: 1 });
  });
});
