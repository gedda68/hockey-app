// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const fixtureUpdate = vi.fn();
const sugUpdate = vi.fn();
const sugUpsert = vi.fn();
let suggestion: Record<string, unknown> | null;
const fixture = { fixtureId: "F1", seasonCompetitionId: "SC1", homeTeamId: "H", awayTeamId: "A", resultStatus: "pending" } as Record<string, unknown>;

vi.mock("@/lib/mongodb", () => ({
  default: Promise.resolve({
    db: () => ({
      collection: (name: string) => {
        if (name === "match_event_suggestions") return { findOne: vi.fn(async () => suggestion), updateOne: (f: unknown, u: Record<string, unknown>, o?: unknown) => (o ? sugUpsert(f, u, o) : sugUpdate(f, u)), find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }), limit: () => ({ toArray: async () => [] }) }) };
        return {
          findOne: vi.fn(async () => (name === "season_competitions" ? { seasonCompetitionId: "SC1", owningAssociationId: "ASSOC" } : name === "fixture_lineups" ? null : fixture)),
          updateOne: fixtureUpdate,
        };
      },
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

import { POST as decide } from "@/app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/suggestions/route";
import { POST as ingest } from "@/app/api/ingest/match-suggestions/route";

const params = { params: Promise.resolve({ seasonCompetitionId: "SC1", fixtureId: "F1" }) };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
const base = { suggestionId: "s1", fixtureId: "F1", owningAssociationId: "ASSOC", source: "ai:v1", status: "proposed", kind: "goal", teamId: "H", memberId: "M1", assistMemberId: null, outcome: null, minute: 10, period: 1, confidence: 0.9 };

beforeEach(() => {
  fixtureUpdate.mockReset().mockResolvedValue({ matchedCount: 1 });
  sugUpdate.mockReset().mockResolvedValue({});
  sugUpsert.mockReset().mockResolvedValue({ upsertedCount: 1 });
  notifyLiveScore.mockClear();
  suggestion = { ...base };
  fixture.resultStatus = "pending";
  delete process.env.MATCH_INGEST_TOKEN;
});

describe("confirm / reject", () => {
  it("confirming adds the event with a fixed id and marks the suggestion confirmed, not corrected", async () => {
    const res = await decide(post({ suggestionId: "s1", action: "confirm" }), params);
    expect(await res.json()).toMatchObject({ ok: true, status: "confirmed", eventId: "ai-s1" });
    expect(fixtureUpdate.mock.calls[0][1].$push.matchEvents).toMatchObject({ eventId: "ai-s1", kind: "goal", memberId: "M1" });
    expect(sugUpdate.mock.calls[0][1].$set).toMatchObject({ status: "confirmed", corrected: false, confirmedEventId: "ai-s1" });
    expect(notifyLiveScore).toHaveBeenCalledTimes(1);
  });

  it("records a correction when the person changes the player", async () => {
    await decide(post({ suggestionId: "s1", action: "confirm", edits: { memberId: "M2" } }), params);
    expect(fixtureUpdate.mock.calls[0][1].$push.matchEvents.memberId).toBe("M2");
    expect(sugUpdate.mock.calls[0][1].$set.corrected).toBe(true);
  });

  it("refuses a player who is not in that team, and changes nothing", async () => {
    const res = await decide(post({ suggestionId: "s1", action: "confirm", edits: { memberId: "M3" } }), params);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(fixtureUpdate).not.toHaveBeenCalled();
    expect(sugUpdate).not.toHaveBeenCalled();
  });

  it("reject leaves the match alone", async () => {
    const res = await decide(post({ suggestionId: "s1", action: "reject" }), params);
    expect(await res.json()).toMatchObject({ status: "rejected" });
    expect(fixtureUpdate).not.toHaveBeenCalled();
    expect(sugUpdate.mock.calls[0][1].$set.status).toBe("rejected");
  });

  it("does nothing a second time", async () => {
    suggestion = { ...base, status: "confirmed" };
    const res = await decide(post({ suggestionId: "s1", action: "confirm" }), params);
    expect(await res.json()).toMatchObject({ already: "confirmed" });
    expect(fixtureUpdate).not.toHaveBeenCalled();
  });

  it("is closed once the result is approved", async () => {
    fixture.resultStatus = "approved";
    expect((await decide(post({ suggestionId: "s1", action: "confirm" }), params)).status).toBe(409);
  });
});

describe("ingest", () => {
  const body = { fixtureId: "F1", source: "ai:v1", suggestions: [{ externalId: "1", kind: "goal", teamId: "H", confidence: 0.8 }, { externalId: "2", kind: "goal", teamId: "ZZ", confidence: 0.8 }] };

  it("is off until a token is set, and refuses a wrong token", async () => {
    expect((await ingest(post(body))).status).toBe(503);
    process.env.MATCH_INGEST_TOKEN = "a-long-enough-secret-token";
    expect((await ingest(post(body, { authorization: "Bearer nope" }))).status).toBe(401);
    expect(sugUpsert).not.toHaveBeenCalled();
  });

  it("stores valid suggestions as proposed, once each, and reports the one for a team not in the match", async () => {
    process.env.MATCH_INGEST_TOKEN = "a-long-enough-secret-token";
    const res = await ingest(post(body, { authorization: "Bearer a-long-enough-secret-token" }));
    expect(await res.json()).toMatchObject({ created: 1, duplicates: 0, rejected: [{ externalId: "2" }] });
    const [filter, update, opts] = sugUpsert.mock.calls[0];
    expect(filter).toEqual({ fixtureId: "F1", source: "ai:v1", externalId: "1" });
    expect(update.$setOnInsert).toMatchObject({ status: "proposed", owningAssociationId: "ASSOC" });
    expect(opts).toEqual({ upsert: true });
  });

  it("counts a repeat as a duplicate", async () => {
    process.env.MATCH_INGEST_TOKEN = "a-long-enough-secret-token";
    sugUpsert.mockResolvedValue({ upsertedCount: 0 });
    const res = await ingest(post({ ...body, suggestions: [body.suggestions[0]] }, { "x-ingest-token": "a-long-enough-secret-token" }));
    expect(await res.json()).toMatchObject({ created: 0, duplicates: 1 });
  });
});
