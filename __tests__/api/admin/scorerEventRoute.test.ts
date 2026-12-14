// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const updateOne = vi.fn();
let lineupPlayers: unknown[] | null = null;
const fixture = { fixtureId: "F1", seasonCompetitionId: "SC1", homeTeamId: "H", awayTeamId: "A", resultStatus: "pending" } as Record<string, unknown>;

vi.mock("@/lib/mongodb", () => ({
  default: Promise.resolve({
    db: () => ({
      collection: (name: string) => ({
        findOne: vi.fn(async () =>
          name === "season_competitions" ? { seasonCompetitionId: "SC1", owningAssociationId: "ASSOC" }
          : name === "fixture_lineups" ? (lineupPlayers ? { players: lineupPlayers } : null)
          : fixture),
        updateOne,
      }),
    }),
  }),
  getDatabaseName: () => "test",
}));
vi.mock("@/lib/access/enforce", () => ({ scopeGuard: vi.fn(async () => null) }));
vi.mock("@/lib/audit/platformAuditLog", () => ({ logPlatformAudit: vi.fn() }));
const notifyLiveScore = vi.hoisted(() => vi.fn<(db: unknown, arg: Record<string, unknown>) => Promise<{ sent: number; inApp: number }>>().mockResolvedValue({ sent: 0, inApp: 0 }));
vi.mock("@/lib/notifications/liveScoreNotify", () => ({ notifyLiveScore }));
vi.mock("@/lib/competitions/matchEventRoster", async (orig) => ({
  ...(await orig<typeof import("@/lib/competitions/matchEventRoster")>()),
  loadRosterMemberIdsByTeamId: vi.fn(async () => new Map([["H", new Set(["M1", "M2"])], ["A", new Set(["M3"])]])),
}));
vi.mock("@/lib/auth/middleware", () => ({
  requirePermission: vi.fn(async () => ({ user: { userId: "U1", email: "u@x" } })),
  requireResourceAccess: vi.fn(async () => ({ user: { userId: "U1" } })),
}));

import { POST, DELETE } from "@/app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/match-events/event/route";
import { requirePermission } from "@/lib/auth/middleware";

const params = { params: Promise.resolve({ seasonCompetitionId: "SC1", fixtureId: "F1" }) };
const req = (method: string, body: unknown) =>
  new NextRequest("http://localhost/api/x", { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const goal = { eventId: "evt-12345678", kind: "goal", teamId: "H", memberId: "M1", minute: 5, period: 1 };

beforeEach(() => {
  updateOne.mockReset().mockResolvedValue({ matchedCount: 1 });
  fixture.resultStatus = "pending";
  lineupPlayers = null;
  notifyLiveScore.mockClear();
  notifyLiveScore.mockResolvedValue({ sent: 0, inApp: 0 });
});

describe("POST add one event", () => {
  it("adds the event to the list without replacing it", async () => {
    const res = await POST(req("POST", { event: goal }), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, duplicate: false });
    const [filter, update] = updateOne.mock.calls[0];
    expect(filter["matchEvents.eventId"]).toEqual({ $ne: "evt-12345678" });
    expect(update.$push.matchEvents).toMatchObject({ kind: "goal", memberId: "M1" });
    expect(update.$set.matchEvents).toBeUndefined();
  });

  it("tells followers about a new goal, but not about a repeat or a card", async () => {
    await POST(req("POST", { event: goal }), params);
    expect(notifyLiveScore).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ eventId: "evt-12345678" }));
    notifyLiveScore.mockClear();
    updateOne.mockResolvedValue({ matchedCount: 0 });
    await POST(req("POST", { event: goal }), params);
    await POST(req("POST", { event: { ...goal, eventId: "evt-card0001", kind: "green_card", reason: "dissent" } }), params);
    expect(notifyLiveScore).not.toHaveBeenCalled();
  });

  it("says duplicate, and changes nothing, when the same event is sent twice", async () => {
    updateOne.mockResolvedValue({ matchedCount: 0 });
    const res = await POST(req("POST", { event: goal }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).duplicate).toBe(true);
  });

  it("accepts a penalty corner with no player", async () => {
    const res = await POST(req("POST", { event: { eventId: "evt-corner01", kind: "penalty_corner", teamId: "A", outcome: "saved" } }), params);
    expect(res.status).toBe(200);
  });

  it("refuses a team that is not in the match", async () => {
    expect((await POST(req("POST", { event: { ...goal, teamId: "Z" } }), params)).status).toBe(400);
  });
  it("refuses a scorer who is not on the team roster", async () => {
    expect((await POST(req("POST", { event: { ...goal, memberId: "M3" } }), params)).status).toBe(400);
  });
  it("refuses an assist by the scorer", async () => {
    expect((await POST(req("POST", { event: { ...goal, assistMemberId: "M1" } }), params)).status).toBe(400);
  });
  it("refuses an event without an id, so a repeat can't be told apart", async () => {
    const { eventId: _omit, ...noId } = goal;
    void _omit;
    expect((await POST(req("POST", { event: noId }), params)).status).toBe(400);
  });
  it("refuses changes once the result is approved", async () => {
    fixture.resultStatus = "approved";
    expect((await POST(req("POST", { event: goal }), params)).status).toBe(409);
  });
  it("passes on the sign-in refusal", async () => {
    vi.mocked(requirePermission).mockResolvedValueOnce({ user: undefined as never, response: NextResponse.json({ error: "no" }, { status: 401 }) });
    expect((await POST(req("POST", { event: goal }), params)).status).toBe(401);
  });
});

describe("only people who played", () => {
  it("accepts a player who is in the match line-up", async () => {
    lineupPlayers = [{ memberId: "M1", started: true }];
    expect((await POST(req("POST", { event: goal }), params)).status).toBe(200);
  });
  it("refuses a player named in the squad as not having played", async () => {
    lineupPlayers = [{ memberId: "M1", didNotPlay: true }, { memberId: "M2", started: true }];
    expect((await POST(req("POST", { event: goal }), params)).status).toBe(400);
  });
  it("refuses a player who is on the roster but not in the line-up", async () => {
    lineupPlayers = [{ memberId: "M2", started: true }];
    expect((await POST(req("POST", { event: goal }), params)).status).toBe(400);
  });
  it("checks the assist too", async () => {
    lineupPlayers = [{ memberId: "M1", started: true }];
    expect((await POST(req("POST", { event: { ...goal, assistMemberId: "M2" } }), params)).status).toBe(400);
  });
  it("does not need a line-up for a team event", async () => {
    lineupPlayers = [{ memberId: "M2", started: true }];
    expect((await POST(req("POST", { event: { eventId: "evt-lc000001", kind: "long_corner", teamId: "H" } }), params)).status).toBe(200);
  });
});

describe("DELETE take one event off", () => {
  it("removes only that event", async () => {
    const res = await DELETE(req("DELETE", { eventId: "evt-12345678" }), params);
    expect(await res.json()).toMatchObject({ ok: true, removed: true });
    const [, update] = updateOne.mock.calls[0];
    expect(update.$pull.matchEvents).toEqual({ $or: [{ eventId: "evt-12345678" }, { forEventId: "evt-12345678" }] }); // its bonus attempt goes too
  });
  it("is fine when the event is already gone", async () => {
    updateOne.mockResolvedValue({ matchedCount: 0 });
    const res = await DELETE(req("DELETE", { eventId: "nope" }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).removed).toBe(false);
  });
});
