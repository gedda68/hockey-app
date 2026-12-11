import { describe, it, expect } from "vitest";
import { buildLiveFeed } from "@/lib/public/liveFeed";
import type { PublicMatchCentre } from "@/lib/data/matches";

const ev = (eventId: string, kind: string, teamId: string, extra: Record<string, unknown> = {}) => ({ eventId, kind, teamId, memberId: "", ...extra });

function centre(over: Record<string, unknown> = {}, events: Record<string, unknown>[] = []): PublicMatchCentre {
  return {
    match: {
      matchId: "fx1", division: "Div 1", round: 1, status: "Live", dateTime: "2026-12-12T00:00:00.000Z",
      homeTeam: "Home", homeTeamId: "H", awayTeam: "Away", awayTeamId: "A", awayTeamIcon: "a.png",
      matchEvents: events, ...over,
    },
    teamNameById: { H: "Home", A: "Away" },
    venue: { name: "Field 1", addressLine: null },
    players: { p1: { memberId: "p1", name: "Sam Smith", shirtNumber: 7 }, p2: { memberId: "p2", name: "Jo Lee", shirtNumber: 9 } },
  } as unknown as PublicMatchCentre;
}
const NOW = new Date("2026-12-12T00:23:30.000Z").getTime();

describe("buildLiveFeed", () => {
  it("shows the live minute and the score worked out from goals", () => {
    const f = buildLiveFeed(centre({}, [ev("e1", "goal", "H", { memberId: "p1" }), ev("e2", "goal", "H", { memberId: "p1" }), ev("e3", "penalty_stroke_goal", "A", { memberId: "p2" }), ev("e4", "green_card", "A", { memberId: "p2", reason: "dissent" })]), { nowMs: NOW });
    expect(f.status).toBe("live");
    expect(f.clock).toBe("24'");
    expect(f.home.score).toBe(2);
    expect(f.away.score).toBe(1);
    expect(f.away.icon).toBe("a.png");
    expect(f.eventCount).toBe(4);
    expect(f.lastEventId).toBe("e4");
  });

  it("names players, leaves team events nameless and never carries a card reason", () => {
    const f = buildLiveFeed(centre({}, [ev("e1", "goal", "H", { memberId: "p1", assistMemberId: "p2" }), ev("e2", "penalty_corner", "A", { outcome: "saved" })]), { nowMs: NOW });
    expect(f.events[0]).toMatchObject({ playerName: "Sam Smith", shirtNumber: 7, assistName: "Jo Lee", teamName: "Home" });
    expect(f.events[1]).toMatchObject({ playerName: "", outcome: "saved" });
    expect(JSON.stringify(f)).not.toContain("dissent");
    expect(Object.keys(f.events[0])).not.toContain("reason");
  });

  it("returns only events after `since`, and everything when the id is unknown", () => {
    const all = [ev("e1", "goal", "H"), ev("e2", "goal", "H"), ev("e3", "goal", "A")];
    expect(buildLiveFeed(centre({}, all), { since: "e1", nowMs: NOW }).events.map((e) => e.eventId)).toEqual(["e2", "e3"]);
    expect(buildLiveFeed(centre({}, all), { since: "nope", nowMs: NOW }).events).toHaveLength(3);
    expect(buildLiveFeed(centre({}, all), { since: "e3", nowMs: NOW }).events).toHaveLength(0);
  });

  it("caps the list, uses the stored score and marks finals FT", () => {
    const many = Array.from({ length: 100 }, (_, i) => ev(`e${i}`, "circle_entry", "H"));
    const f = buildLiveFeed(centre({ status: "Final", homeScore: 3, awayScore: 1 }, many), { nowMs: NOW });
    expect(f.events).toHaveLength(60);
    expect(f.events[59].eventId).toBe("e99");
    expect([f.status, f.clock, f.home.score, f.away.score]).toEqual(["final", "FT", 3, 1]);
  });

  it("has no score before a match starts", () => {
    const f = buildLiveFeed(centre({ status: "Scheduled" }, []), { nowMs: NOW });
    expect([f.status, f.clock, f.home.score]).toEqual(["scheduled", "", null]);
  });
});

import { describeLiveEvent, mergeLiveEvents, livePollMs, isGoalKind, type LiveFeedEvent } from "@/lib/public/liveFeed";

const lf = (o: Partial<LiveFeedEvent>): LiveFeedEvent => ({ eventId: "x", kind: "goal", teamId: "H", teamName: "Home", period: 1, minute: 3, playerName: "", shirtNumber: null, assistName: "", outcome: null, durationMinutes: null, ...o });

describe("ticker helpers", () => {
  it("describes player and team events", () => {
    expect(describeLiveEvent(lf({ playerName: "Sam Smith", shirtNumber: 7, assistName: "Jo Lee" }))).toEqual({ title: "Goal", detail: "#7 Sam Smith · assist Jo Lee" });
    expect(describeLiveEvent(lf({ kind: "penalty_corner", outcome: "saved" }))).toEqual({ title: "Penalty corner", detail: "Home · saved" });
    expect(describeLiveEvent(lf({ kind: "yellow_card", playerName: "Jo Lee", durationMinutes: 5 })).detail).toBe("Jo Lee · 5 min");
  });
  it("merges only new events and keeps them in order", () => {
    const a = [lf({ eventId: "1" }), lf({ eventId: "2" })];
    expect(mergeLiveEvents(a, [lf({ eventId: "2" })])).toBe(a);
    expect(mergeLiveEvents(a, [lf({ eventId: "2" }), lf({ eventId: "3" })]).map((e) => e.eventId)).toEqual(["1", "2", "3"]);
    expect(mergeLiveEvents(a, [lf({ eventId: "3" })], 2).map((e) => e.eventId)).toEqual(["2", "3"]);
  });
  it("polls fast when live, slowly before, never after", () => {
    expect([livePollMs("live"), livePollMs("scheduled"), livePollMs("final")]).toEqual([5000, 30000, null]);
    expect([isGoalKind("goal"), isGoalKind("gk_save")]).toEqual([true, false]);
  });
});
