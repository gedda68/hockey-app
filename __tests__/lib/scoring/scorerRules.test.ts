// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  applyOps, clockLabel, clockMinute, clockNextPeriod, clockSetMinute, clockStart, clockStop, enqueueUndo, newClock, newEventId,
  scoreFromEvents, shootoutFromEvents, type ScorerEvent, type ScorerOp,
} from "@/lib/scoring/scorerRules";

const ev = (eventId: string, kind: ScorerEvent["kind"], teamId: string): ScorerEvent => ({ eventId, kind, teamId, memberId: kind === "penalty_corner" ? "" : "M1" });

describe("score from events", () => {
  it("counts goals and penalty stroke goals for each team, and not shootout goals, cards or corners", () => {
    const events = [ev("1", "goal", "H"), ev("2", "goal", "H"), ev("3", "penalty_stroke_goal", "A"), ev("4", "shootout_goal", "A"), ev("5", "green_card", "H"), ev("6", "penalty_corner", "H")];
    expect(scoreFromEvents(events, "H", "A")).toEqual({ home: 2, away: 1 });
    expect(shootoutFromEvents(events, "H", "A")).toEqual({ home: 0, away: 1 });
  });
});

describe("match clock", () => {
  const t0 = 1_000_000;
  it("starts at minute 1 and counts while running", () => {
    const c = clockStart(newClock(), t0);
    expect(clockMinute(c, t0)).toBe(1);
    expect(clockMinute(c, t0 + 59_000)).toBe(1);
    expect(clockMinute(c, t0 + 60_000)).toBe(2);
    expect(clockLabel(c, t0 + 125_000)).toBe("02:05");
  });
  it("holds the time while paused and carries on from there", () => {
    const c = clockStop(clockStart(newClock(), t0), t0 + 300_000);
    expect(clockLabel(c, t0 + 9_999_999)).toBe("05:00");
    const r = clockStart(c, t0 + 400_000);
    expect(clockLabel(r, t0 + 460_000)).toBe("06:00");
  });
  it("ending a period stops the clock and moves on a period", () => {
    const c = clockNextPeriod(clockStart(newClock(), t0), t0 + 900_000);
    expect(c.period).toBe(2);
    expect(c.runningSince).toBeNull();
    expect(clockLabel(c, t0 + 5_000_000)).toBe("15:00");
  });
  it("can be corrected by hand", () => {
    const c = clockSetMinute(clockStart(newClock(), t0), 20, t0 + 1000);
    expect(clockMinute(c, t0 + 1000)).toBe(20);
    expect(clockMinute(c, t0 + 61_000)).toBe(21);
  });
  it("does not start twice or stop twice", () => {
    const c = clockStart(newClock(), t0);
    expect(clockStart(c, t0 + 5000)).toBe(c);
    const s = clockStop(newClock(), t0);
    expect(clockStop(s, t0 + 5000)).toBe(s);
  });
});

describe("queue of changes waiting to send", () => {
  it("shows saved events plus queued ones, and applies undo", () => {
    const saved = [ev("a", "goal", "H")];
    const queue: ScorerOp[] = [{ op: "add", event: ev("b", "goal", "A") }, { op: "undo", eventId: "a" }];
    expect(applyOps(saved, queue).map((e) => e.eventId)).toEqual(["b"]);
  });
  it("does not show an event twice when it is both saved and still queued", () => {
    const saved = [ev("a", "goal", "H")];
    expect(applyOps(saved, [{ op: "add", event: ev("a", "goal", "H") }])).toHaveLength(1);
  });
  it("cancels a change that has not been sent instead of queuing an undo", () => {
    const q: ScorerOp[] = [{ op: "add", event: ev("b", "goal", "A") }];
    expect(enqueueUndo(q, "b")).toEqual([]);
  });
  it("queues an undo for something already saved", () => {
    expect(enqueueUndo([], "a")).toEqual([{ op: "undo", eventId: "a" }]);
  });
  it("makes distinct event ids", () => {
    expect(newEventId()).not.toBe(newEventId());
    expect(newEventId().length).toBeGreaterThanOrEqual(8);
  });
});

describe("events entered after the game", () => {
  it("keep the minute and period they were given, and a missing minute stays empty", () => {
    const withTime: ScorerEvent = { ...ev("a", "goal", "H"), period: 3, minute: 41 };
    const noTime: ScorerEvent = { ...ev("b", "goal", "A"), period: 2, minute: null };
    const out = applyOps([], [{ op: "add", event: withTime }, { op: "add", event: noTime }]);
    expect(out.map((e) => [e.period, e.minute])).toEqual([[3, 41], [2, null]]);
    expect(scoreFromEvents(out, "H", "A")).toEqual({ home: 1, away: 1 });
  });
});
