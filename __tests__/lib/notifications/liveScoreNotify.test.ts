import { describe, it, expect, vi, beforeEach } from "vitest";

const send = vi.hoisted(() => vi.fn<(db: unknown, arg: Record<string, unknown>) => Promise<{ attempted: number; delivered: number; failed: number }>>().mockResolvedValue({ attempted: 2, delivered: 2, failed: 0 }));
vi.mock("@/lib/notifications/fanFixturePushNotify", () => ({ sendFanFixturePushForFollowedTeams: send }));
vi.mock("@/lib/email/client", () => ({ APP_URL: "https://app.test" }));

import { notifyLiveScore, buildGoalPush, buildFullTimePush } from "@/lib/notifications/liveScoreNotify";

const START = new Date("2026-12-12T00:00:00.000Z");
const NOW = START.getTime() + 25 * 60_000;
let fixture: Record<string, unknown>;
let member: Record<string, unknown>;
const seen = new Set<string>();

const db = {
  collection: (name: string) => ({
    findOne: async () => (name === "league_fixtures" ? fixture : name === "members" ? member : null),
    find: () => ({ toArray: async () => [{ teamId: "H", name: "Home HC" }, { teamId: "A", name: "Away HC" }] }),
    updateOne: async (f: { key: string }) => { const first = !seen.has(f.key); seen.add(f.key); return { upsertedCount: first ? 1 : 0 }; },
  }),
} as never;

beforeEach(() => {
  send.mockClear();
  send.mockResolvedValue({ attempted: 2, delivered: 2, failed: 0 });
  seen.clear();
  fixture = { fixtureId: "fx", published: true, status: "in_progress", scheduledStart: START.toISOString(), homeTeamId: "H", awayTeamId: "A", result: { homeScore: 2, awayScore: 1 }, matchEvents: [
    { eventId: "e1", kind: "goal", teamId: "H", memberId: "m1", minute: 24 },
    { eventId: "e0", kind: "goal", teamId: "A", memberId: "m2", minute: 5 },
    { eventId: "e2", kind: "green_card", teamId: "A", memberId: "m2" },
  ] };
  member = { memberId: "m1", personalInfo: { firstName: "Sam", lastName: "Smith" } };
});

describe("live score push", () => {
  it("sends a goal to live-score followers with the score and scorer", async () => {
    const r = await notifyLiveScore(db, { fixtureId: "fx", eventId: "e1", nowMs: NOW });
    expect(r.sent).toBe(2);
    const arg = send.mock.calls[0][1] as { payload: { title: string; body: string; url: string }; preference: string; homeTeamId: string };
    expect(arg.preference).toBe("notifyLiveScoresPush");
    expect(arg.payload).toEqual({ title: "GOAL! Home HC", body: "Home HC 1–1 Away HC (Sam Smith 24')", url: "https://app.test/competitions/matches/fx/live" });
  });

  it("sends each goal once", async () => {
    await notifyLiveScore(db, { fixtureId: "fx", eventId: "e1", nowMs: NOW });
    await notifyLiveScore(db, { fixtureId: "fx", eventId: "e1", nowMs: NOW });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not name a protected player", async () => {
    member.privacy = { protected: true };
    await notifyLiveScore(db, { fixtureId: "fx", eventId: "e1", nowMs: NOW });
    expect((send.mock.calls[0][1] as { payload: { body: string } }).payload.body).toBe("Home HC 1–1 Away HC (24')");
  });

  it("sends nothing for cards, finished matches or matches played long ago", async () => {
    expect((await notifyLiveScore(db, { fixtureId: "fx", eventId: "e2", nowMs: NOW })).sent).toBe(0);
    expect((await notifyLiveScore(db, { fixtureId: "fx", eventId: "e1", nowMs: START.getTime() + 6 * 3_600_000 })).sent).toBe(0);
    fixture.status = "completed";
    expect((await notifyLiveScore(db, { fixtureId: "fx", eventId: "e1", nowMs: NOW })).sent).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends full time once, using the final result", async () => {
    fixture.status = "completed";
    await notifyLiveScore(db, { fixtureId: "fx", fullTime: true });
    await notifyLiveScore(db, { fixtureId: "fx", fullTime: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls[0][1] as { payload: unknown }).payload).toEqual({ title: "Full time: Home HC win", body: "Home HC 2–1 Away HC", url: "https://app.test/competitions/matches/fx/live" });
  });

  it("words draws and away wins", () => {
    expect(buildFullTimePush({ home: "A", away: "B", homeScore: 1, awayScore: 1, url: "u" }).title).toBe("Full time: Draw");
    expect(buildFullTimePush({ home: "A", away: "B", homeScore: 0, awayScore: 3, url: "u" }).title).toBe("Full time: B win");
    expect(buildGoalPush({ home: "A", away: "B", homeScore: 1, awayScore: 0, scoringTeam: "A", scorer: "", minute: null, url: "u" }).body).toBe("A 1–0 B");
  });
});
