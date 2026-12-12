// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const follows = { findOne: vi.fn(), countDocuments: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn(), find: vi.fn() };
const notifs = { updateMany: vi.fn(), find: vi.fn() };
let session: { memberId?: string } | null;
const resolve = vi.hoisted(() => vi.fn<(db: unknown, kind: string, id: string) => Promise<{ name: string; href: string | null } | null>>());

vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => session }));
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => ({ collection: (n: string) => (n === "member_follows" ? follows : notifs) }) }));
vi.mock("@/lib/follows/resolveTarget", () => ({ resolveFollowTarget: resolve }));

import { GET, POST, PATCH, DELETE } from "@/app/api/member/follows/route";

const req = (method: string, url = "http://localhost/api/member/follows", body?: unknown) =>
  new NextRequest(url, { method, body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json" } });

beforeEach(() => {
  session = { memberId: "M1" };
  Object.values(follows).forEach((f) => f.mockReset());
  Object.values(notifs).forEach((f) => f.mockReset());
  follows.findOne.mockResolvedValue(null);
  follows.countDocuments.mockResolvedValue(0);
  follows.updateOne.mockResolvedValue({ matchedCount: 1 });
  resolve.mockReset().mockResolvedValue({ name: "Home HC", href: null });
});

describe("follows API", () => {
  it("needs a signed-in member", async () => {
    session = null;
    expect((await GET(req("GET"))).status).toBe(401);
    expect((await POST(req("POST", undefined, { kind: "team", targetId: "H" }))).status).toBe(401);
  });

  it("follows a team, keeping the name from the target and both alerts on by default", async () => {
    const res = await POST(req("POST", undefined, { kind: "team", targetId: "H" }));
    expect(await res.json()).toMatchObject({ ok: true, name: "Home HC" });
    const [filter, update, opts] = follows.updateOne.mock.calls[0];
    expect(filter).toEqual({ memberId: "M1", kind: "team", targetId: "H" });
    expect(update.$set).toEqual({ name: "Home HC", goals: true, results: true });
    expect(opts).toEqual({ upsert: true });
  });

  it("refuses something that can't be followed (a child, a protected person, a missing thing)", async () => {
    resolve.mockResolvedValue(null);
    const res = await POST(req("POST", undefined, { kind: "person", targetId: "kid" }));
    expect(res.status).toBe(404);
    expect(follows.updateOne).not.toHaveBeenCalled();
  });

  it("stops at the limit for a new follow but lets an existing one be updated", async () => {
    follows.countDocuments.mockResolvedValue(200);
    expect((await POST(req("POST", undefined, { kind: "team", targetId: "H" }))).status).toBe(409);
    follows.findOne.mockResolvedValue({ followId: "x" });
    expect((await POST(req("POST", undefined, { kind: "team", targetId: "H", goals: false }))).status).toBe(200);
  });

  it("rejects unknown kinds", async () => {
    expect((await POST(req("POST", undefined, { kind: "venue", targetId: "V" }))).status).toBe(400);
  });

  it("lists follows with a badge per follow from unread live alerts", async () => {
    follows.find.mockReturnValue({ sort: () => ({ limit: () => ({ toArray: async () => [{ followId: "f1", memberId: "M1", kind: "team", targetId: "H", name: "Home HC", goals: true, results: true }, { followId: "f2", memberId: "M1", kind: "match", targetId: "F", name: "A v B", goals: true, results: true }] }) }) });
    notifs.find.mockReturnValue({ limit: () => ({ toArray: async () => [{ refs: ["team:H", "match:F"] }, { refs: ["team:H"] }] }) });
    const j = await (await GET(req("GET"))).json();
    expect(j.totalBadge).toBe(2);
    expect(j.follows.map((f: { badge: number }) => f.badge)).toEqual([2, 1]);
    expect(j.follows[1].href).toBe("/competitions/matches/F");
  });

  it("changes settings, and says so when you aren't following it", async () => {
    expect((await PATCH(req("PATCH", undefined, { kind: "team", targetId: "H", goals: false }))).status).toBe(200);
    expect(follows.updateOne.mock.calls[0][1]).toEqual({ $set: { goals: false } });
    follows.updateOne.mockResolvedValue({ matchedCount: 0 });
    expect((await PATCH(req("PATCH", undefined, { kind: "team", targetId: "H", results: true }))).status).toBe(404);
    expect((await PATCH(req("PATCH", undefined, { kind: "team", targetId: "H" }))).status).toBe(400);
  });

  it("marks live alerts seen for one follow or all, only for me", async () => {
    await PATCH(req("PATCH", undefined, { action: "seen", kind: "team", targetId: "H" }));
    expect(notifs.updateMany.mock.calls[0][0]).toEqual({ memberId: "M1", source: "live", readAt: null, refs: "team:H" });
    await PATCH(req("PATCH", undefined, { action: "seen" }));
    expect(notifs.updateMany.mock.calls[1][0]).toEqual({ memberId: "M1", source: "live", readAt: null });
  });

  it("stops following", async () => {
    expect((await DELETE(req("DELETE", "http://localhost/api/member/follows?kind=team&targetId=H"))).status).toBe(200);
    expect(follows.deleteOne).toHaveBeenCalledWith({ memberId: "M1", kind: "team", targetId: "H" });
    expect((await DELETE(req("DELETE", "http://localhost/api/member/follows?kind=bogus&targetId=H"))).status).toBe(400);
  });
});
